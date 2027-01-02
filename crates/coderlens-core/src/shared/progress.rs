use std::time::{Duration, Instant};

/// Shared interval used to throttle user-facing progress callbacks/events.
pub const DEFAULT_PROGRESS_INTERVAL: Duration = Duration::from_millis(80);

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

/// Throttles progress values before forwarding them to a callback. Callers
/// provide only the effect (emit an event, write to stderr); timing policy
/// stays in core.
pub struct ProgressReporter<'a, T> {
    throttle: Throttle,
    on_progress: &'a mut dyn FnMut(T),
}

impl<'a, T> ProgressReporter<'a, T> {
    pub fn new(on_progress: &'a mut dyn FnMut(T)) -> Self {
        Self::with_interval(DEFAULT_PROGRESS_INTERVAL, on_progress)
    }

    pub fn with_interval(interval: Duration, on_progress: &'a mut dyn FnMut(T)) -> Self {
        Self {
            throttle: Throttle::new(interval),
            on_progress,
        }
    }

    pub fn report(&mut self, progress: T) {
        if self.throttle.ready() {
            (self.on_progress)(progress);
        }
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

    #[test]
    fn reporter_forwards_only_allowed_progress() {
        let mut seen = Vec::new();
        {
            let mut callback = |value: u32| seen.push(value);
            let mut reporter =
                ProgressReporter::with_interval(Duration::from_secs(60), &mut callback);
            reporter.report(1);
            reporter.report(2);
        }
        assert_eq!(seen, vec![1]);
    }

    #[test]
    fn zero_interval_reporter_forwards_every_value() {
        let mut seen = Vec::new();
        {
            let mut callback = |value: u32| seen.push(value);
            let mut reporter = ProgressReporter::with_interval(Duration::ZERO, &mut callback);
            reporter.report(1);
            reporter.report(2);
        }
        assert_eq!(seen, vec![1, 2]);
    }
}
