import sys
from pathlib import Path

from fastapi.testclient import TestClient

SRC_DIR = str(Path(__file__).resolve().parents[2] / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)


def test_single_and_multi_root_lifecycle(tmp_path):
    root_a = tmp_path / "alpha"
    root_b = tmp_path / "beta"
    nested = root_a / "sub"
    root_a.mkdir()
    root_b.mkdir()
    nested.mkdir()

    (root_a / "README.md").write_text("# Alpha\n\nSharedKeyword from alpha folder.", encoding="utf-8")
    (nested / "deep.md").write_text("# Deep\n\nNested note.", encoding="utf-8")
    (root_b / "README.md").write_text("# Beta\n\nSharedKeyword from beta folder.", encoding="utf-8")

    import markdesk.main as m

    with TestClient(m.app) as client:
        # Switch to single root A
        r = client.post("/api/workspace", json={"path": str(root_a)})
        assert r.status_code == 200
        assert len(r.json()["roots"]) == 1

        # Single-root tree is flat (no is_root wrapper)
        tree_single = client.get("/api/tree").json()
        assert all(not n.get("is_root") for n in tree_single)

        # Reject removing last remaining root
        rm_last = client.post("/api/workspace/remove", json={"path": str(root_a)})
        assert rm_last.status_code == 400

        # Reject overlapping nested folder
        overlap = client.post("/api/workspace/add", json={"path": str(nested)})
        assert overlap.status_code == 409

        # Mount second root B
        add_b = client.post("/api/workspace/add", json={"path": str(root_b)})
        assert add_b.status_code == 200
        assert add_b.json()["status"] == "success"
        assert len(add_b.json()["roots"]) == 2

        # Multi-root tree groups under top-level is_root nodes
        tree_multi = client.get("/api/tree").json()
        assert len(tree_multi) == 2
        assert all(n.get("is_root") is True for n in tree_multi)
        assert {n["name"] for n in tree_multi} == {"alpha", "beta"}

        # Cross-root search finds matches in both roots and tags root_name
        hits = client.get("/api/search", params={"q": "SharedKeyword"}).json()
        assert {h["root_name"] for h in hits} == {"alpha", "beta"}

        # Creating a file targeting root B puts it in root B
        created = client.post("/api/create", json={"path": "new-beta.md", "type": "file", "root": str(root_b)})
        assert created.status_code == 200
        assert created.json()["root_name"] == "beta"
        assert (root_b / "new-beta.md").exists()

        # Cannot access files outside active roots
        outside = tmp_path / "secret.md"
        outside.write_text("nope", encoding="utf-8")
        assert client.get("/api/file", params={"path": str(outside)}).status_code == 403

        # Unmount root B cleanly
        rm_b = client.post("/api/workspace/remove", json={"path": str(root_b)})
        assert rm_b.status_code == 200
        assert len(rm_b.json()["roots"]) == 1

        # Back to single-root flat tree seamlessly
        tree_after = client.get("/api/tree").json()
        assert all(not n.get("is_root") for n in tree_after)
