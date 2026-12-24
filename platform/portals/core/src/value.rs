//! Reading the values other programs send.

use zbus::wire::Type;
use zbus::OwnedVariant;

/// `value` as a `T`, or `None` if it has another type.
///
/// Use this for anything that holds a structure. zbus's own conversion panics
/// on a structure with fewer fields than `T`, which ends the thread reading
/// it.
pub fn read<T>(value: OwnedVariant) -> Option<T>
where
    T: Type + TryFrom<OwnedVariant>,
{
    if value.value_signature() == T::SIGNATURE {
        T::try_from(value).ok()
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use zbus::Variant;

    fn sent(value: Variant<'static>) -> OwnedVariant {
        OwnedVariant::try_from(value).expect("an ownable value")
    }

    #[test]
    fn a_value_of_the_type_asked_for_is_read() {
        assert_eq!(
            read::<(String, u32)>(sent(Variant::from(("a", 1u32)))),
            Some(("a".to_string(), 1))
        );
        assert_eq!(
            read::<Vec<(String, u32)>>(sent(Variant::from(vec![("a", 1u32)]))),
            Some(vec![("a".to_string(), 1)])
        );
    }

    #[test]
    fn a_structure_with_other_fields_is_not_read() {
        for value in [
            Variant::from(("a",)),
            Variant::from(("a", 1u32, 2u32)),
            Variant::from(("a", "b")),
            Variant::from("a"),
        ] {
            assert_eq!(read::<(String, u32)>(sent(value)), None);
        }
    }

    #[test]
    fn a_list_of_structures_with_other_fields_is_not_read() {
        assert_eq!(
            read::<Vec<(String, u32)>>(sent(Variant::from(vec![("a",)]))),
            None
        );
    }
}
