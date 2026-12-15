//! Task boards: a topic marked with [`Node::column_status`] is a column, the
//! topics directly below it are its cards. A card's task status and its
//! column say the same thing. The model does not enforce that; whoever moves
//! a card or changes a status asks here what else has to change and sends
//! both in one batch, so they also undo together.

use crate::model::{NodeId, Sheet, TaskStatus};

/// The status a topic gets when it is placed directly below `parent`.
pub fn status_in(sheet: &Sheet, parent: Option<NodeId>) -> Option<TaskStatus> {
    sheet.nodes.get(&parent?)?.column_status
}

/// The column a card belongs in once its task has `status`: a column next to
/// the one it is in now. `None` when the topic is not a card, already sits
/// in the right column, or the board has no column for the status.
pub fn column_for(sheet: &Sheet, node: NodeId, status: TaskStatus) -> Option<NodeId> {
    let column = sheet.nodes.get(&sheet.nodes.get(&node)?.parent?)?;
    let current = column.column_status?;
    if current == status {
        return None;
    }
    sheet.siblings(column.parent)?.iter().copied().find(|id| {
        sheet
            .nodes
            .get(id)
            .is_some_and(|n| n.column_status == Some(status))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Node, Point, SheetId, SheetKind};
    use uuid::Uuid;

    fn id(n: u128) -> NodeId {
        NodeId(Uuid::from_u128(n))
    }

    /// board(1) -> [open(2) -> [card(5) -> [sub(6)]], doing(3), plain(4) -> [other(7)]]
    fn board() -> Sheet {
        let mut sheet = Sheet::new(SheetId(Uuid::from_u128(9)), "Board", SheetKind::Mindmap);
        let mut add = |n: u128, parent: Option<u128>, column: Option<TaskStatus>| {
            let mut node = Node::new(id(n), parent.map(id), format!("n{n}"), Point::new(0.0, 0.0));
            node.column_status = column;
            sheet.nodes.insert(id(n), node);
            match parent {
                Some(p) => sheet.nodes.get_mut(&id(p)).unwrap().children.push(id(n)),
                None => sheet.roots.push(id(n)),
            }
        };
        add(1, None, None);
        add(2, Some(1), Some(TaskStatus::Open));
        add(3, Some(1), Some(TaskStatus::InProgress));
        add(4, Some(1), None);
        add(5, Some(2), None);
        add(6, Some(5), None);
        add(7, Some(4), None);
        sheet
    }

    #[test]
    fn a_column_gives_its_status_to_what_is_placed_in_it() {
        let s = board();
        assert_eq!(status_in(&s, Some(id(3))), Some(TaskStatus::InProgress));
        assert_eq!(status_in(&s, Some(id(4))), None);
        assert_eq!(
            status_in(&s, Some(id(5))),
            None,
            "below a card, not in the column"
        );
        assert_eq!(status_in(&s, None), None);
    }

    #[test]
    fn a_card_follows_its_status_to_the_neighbouring_column() {
        let s = board();
        assert_eq!(column_for(&s, id(5), TaskStatus::InProgress), Some(id(3)));
        assert_eq!(
            column_for(&s, id(5), TaskStatus::Open),
            None,
            "already there"
        );
        assert_eq!(
            column_for(&s, id(5), TaskStatus::Done),
            None,
            "no such column"
        );
        assert_eq!(
            column_for(&s, id(6), TaskStatus::InProgress),
            None,
            "a subtask stays"
        );
        assert_eq!(
            column_for(&s, id(7), TaskStatus::InProgress),
            None,
            "not on a board"
        );
        assert_eq!(column_for(&s, id(1), TaskStatus::InProgress), None);
    }
}
