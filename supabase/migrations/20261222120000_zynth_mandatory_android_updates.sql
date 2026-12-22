alter table public.zynth_app_release_controls
  add column if not exists force_update_enabled boolean not null default false,
  add column if not exists minimum_supported_version_code integer not null default 0
    check (minimum_supported_version_code >= 0),
  add column if not exists update_message text not null default 'A new version of ZYNTH is required. Please update to continue.'
    check (char_length(update_message) between 1 and 500);

comment on column public.zynth_app_release_controls.force_update_enabled is
  'When enabled, Android TWA builds below minimum_supported_version_code are blocked.';
comment on column public.zynth_app_release_controls.minimum_supported_version_code is
  'Minimum Android APK versionCode permitted to use protected ZYNTH features.';
