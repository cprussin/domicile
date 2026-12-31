//! Has a model write its answer, one token at a time.

/// The tokens written after `asked`, until `end` or `most` of them. `next`
/// takes tokens the model has not read yet, and answers the one that follows.
pub fn answer<E>(
    asked: &[u32],
    end: u32,
    most: usize,
    mut next: impl FnMut(&[u32]) -> Result<u32, E>,
) -> Result<Vec<u32>, E> {
    let mut written = Vec::new();
    let mut token = next(asked)?;
    while token != end && written.len() < most {
        written.push(token);
        token = next(&[token])?;
    }
    Ok(written)
}

#[cfg(test)]
mod tests {
    use super::*;

    const END: u32 = 9;

    #[test]
    fn it_reads_the_question_once_and_then_each_token_it_wrote() {
        let mut read = Vec::new();
        let mut says = [3, 4, END].into_iter();
        let written = answer(&[1, 2], END, 10, |tokens| {
            read.push(tokens.to_vec());
            says.next().ok_or("it had ended")
        });
        assert_eq!(written, Ok(vec![3, 4]));
        assert_eq!(read, vec![vec![1, 2], vec![3], vec![4]]);
    }

    #[test]
    fn a_model_that_never_ends_is_stopped() {
        let written = answer(&[1], END, 3, |_| Ok::<_, ()>(5));
        assert_eq!(written, Ok(vec![5, 5, 5]));
    }
}
