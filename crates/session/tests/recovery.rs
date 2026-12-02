use mindmap_session::{Session, dispatch, set_recovery_dir};
use serde_json::json;

#[test]
fn unsaved_changes_survive_a_crash_and_saving_clears_them() {
    let dir = tempfile::tempdir().unwrap();
    set_recovery_dir(dir.path().join("recovery"));
    let mut crashed = Session::new_document("Plan", "Blatt", "Projekt");
    assert!(
        !crashed.autosave().unwrap(),
        "nothing unsaved, nothing written"
    );
    let st = crashed.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    dispatch(&mut crashed, "execute", json!({ "command": { "type": "set_node_text", "sheet": sheet, "node": root, "text": "Ungesichert" } })).unwrap();
    assert!(crashed.autosave().unwrap());
    assert!(
        !crashed.autosave().unwrap(),
        "same revision is not written twice"
    );
    // The app "crashes": the session is gone without cleaning up.
    std::mem::forget(crashed);

    let mut next = Session::new_document("", "Blatt", "Neu");
    let list = next.recovery_list();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].title, "Plan");
    let st = dispatch(&mut next, "recover", json!({ "file": list[0].file })).unwrap();
    assert_eq!(
        st["document"]["sheets"][0]["nodes"][root.0.to_string()]["text"],
        "Ungesichert"
    );
    assert_eq!(st["dirty"], true);
    assert!(
        next.recovery_list().is_empty(),
        "recovered snapshot is consumed"
    );

    // The recovered document keeps unsaved changes in its own snapshot until saved.
    assert!(next.autosave().unwrap());
    next.save(Some(&dir.path().join("plan.mindmap"))).unwrap();
    assert_eq!(
        std::fs::read_dir(dir.path().join("recovery"))
            .unwrap()
            .count(),
        0,
        "saving removes the snapshot"
    );
    assert!(dispatch(&mut next, "recover", json!({ "file": "../x" })).is_err());
}
