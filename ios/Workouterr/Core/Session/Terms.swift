/// The terms of service and the privacy policy, which live on the website.
nonisolated enum Terms {
    /// The version an account must have accepted: the website's `legalVersion` (`legal-details.ts`), which
    /// `scripts/check-translations.sh` compares it with. New terms need a new build.
    static let currentVersion = "2026-12-27"
}
