'use client';

/** Placeholder until the full privacy policy is ready. Linked from the registration form's privacy box. */
export function PrivacyPolicyPage() {
  function goBack() {
    // Opened in a new tab from the form: close it to return there; otherwise step back, or go to the form.
    if (window.history.length > 1) window.history.back();
    else if (window.opener) window.close();
    else window.location.href = '/onboarding/register?type=agency';
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--bg,#f8f9fc)] px-5 text-center text-[#0f172a] dark:text-white">
      <h1 className="text-3xl font-bold">Privacy Policy</h1>
      <p className="text-base text-[#64748b]">Will be updated soon.</p>
      <button
        type="button"
        onClick={goBack}
        className="mt-2 inline-flex h-11 items-center rounded-full bg-[#151515] px-6 text-sm font-bold text-white hover:bg-[#333] dark:bg-white dark:text-[#151515]"
      >
        ← Back to previous page
      </button>
    </main>
  );
}
