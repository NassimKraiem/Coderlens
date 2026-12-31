use std::time::{Duration, Instant};

/// Limits how often an expensive side effect (such as emitting a progress
/// event) may run.
pub struct Throttle {
    interval: Duration,
    last_emitted: Option<Instant>,
}

impl Throttle {
    pub fn new(interval: Duration) -> Self {
        Self {
            interval,
            last_emitted: None,
        }
    }

    /// Returns `true` when the interval has elapsed, and records the emission.
    pub fn ready(&mut self) -> bool {
        let now = Instant::now();
        let due = self
            .last_emitted
            .map(|at| now.duration_since(at) >= self.interval)
            .unwrap_or(true);
        if due {
            self.last_emitted = Some(now);
        }
        due
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn throttles_subsequent_ready_calls() {
        let mut throttle = Throttle::new(Duration::from_secs(60));
        assert!(throttle.ready());
        assert!(!throttle.ready());
    }

    #[test]
    fn zero_interval_is_always_ready() {
        let mut throttle = Throttle::new(Duration::ZERO);
        assert!(throttle.ready());
        assert!(throttle.ready());
    }
}
