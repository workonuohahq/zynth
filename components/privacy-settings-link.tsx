"use client";

export default function PrivacySettingsLink() {
  return (
    <div className="zynth-privacy-settings-entry">
      <p>You can review or change your analytics choice at any time.</p>
      <button type="button" onClick={() => window.dispatchEvent(new Event("zynth-open-privacy-settings"))}>
        Open privacy choices
      </button>
    </div>
  );
}
