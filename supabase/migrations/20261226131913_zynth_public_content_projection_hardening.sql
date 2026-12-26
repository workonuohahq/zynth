-- Publish only approved public fields through a separate projection table.
-- The admin CMS retains private drafts and verification flags in its own table.
create table if not exists public.zynth_public_site_publication (
  id boolean primary key default true check (id = true),
  content jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.zynth_public_site_publication enable row level security;
revoke all on table public.zynth_public_site_publication from public;
grant select on table public.zynth_public_site_publication to anon, authenticated;
grant insert, update on table public.zynth_public_site_publication to authenticated;

drop policy if exists zynth_public_site_publication_read on public.zynth_public_site_publication;
create policy zynth_public_site_publication_read on public.zynth_public_site_publication
  for select to anon, authenticated using (true);
drop policy if exists zynth_public_site_publication_admin_insert on public.zynth_public_site_publication;
create policy zynth_public_site_publication_admin_insert on public.zynth_public_site_publication
  for insert to authenticated with check (public.zynth_has_role((select auth.uid()), 'admin'));
drop policy if exists zynth_public_site_publication_admin_update on public.zynth_public_site_publication;
create policy zynth_public_site_publication_admin_update on public.zynth_public_site_publication
  for update to authenticated using (public.zynth_has_role((select auth.uid()), 'admin'))
  with check (public.zynth_has_role((select auth.uid()), 'admin'));

-- Invoker trigger: admin writes the source row, RLS allows that admin to maintain
-- the projection in the same transaction. The public table contains no drafts.
create or replace function public.zynth_sync_public_site_content()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
declare v_public_content jsonb;
begin
  v_public_content := pg_catalog.jsonb_build_object(
    'brand', pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'displayName', coalesce(new.content #>> '{brand,displayName}', 'ZYNTH'),
      'legalEntityName', case when coalesce((new.content #>> '{brand,publishCompanyDetails}')::boolean, false) then nullif(new.content #>> '{brand,legalEntityName}', '') else null end,
      'registrationCountry', case when coalesce((new.content #>> '{brand,publishCompanyDetails}')::boolean, false) then nullif(new.content #>> '{brand,registrationCountry}', '') else null end,
      'registrationNumber', case when coalesce((new.content #>> '{brand,publishCompanyDetails}')::boolean, false) then nullif(new.content #>> '{brand,registrationNumber}', '') else null end,
      'businessAddress', case when coalesce((new.content #>> '{brand,publishContactDetails}')::boolean, false) then nullif(new.content #>> '{brand,businessAddress}', '') else null end,
      'supportEmail', case when coalesce((new.content #>> '{brand,publishContactDetails}')::boolean, false) then nullif(new.content #>> '{brand,supportEmail}', '') else null end,
      'supportPhone', case when coalesce((new.content #>> '{brand,publishContactDetails}')::boolean, false) then nullif(new.content #>> '{brand,supportPhone}', '') else null end,
      'regulatoryPosition', case when coalesce((new.content #>> '{brand,publishRegulatoryDetails}')::boolean, false) then nullif(new.content #>> '{brand,regulatoryPosition}', '') else null end,
      'regulator', case when coalesce((new.content #>> '{brand,publishRegulatoryDetails}')::boolean, false) then nullif(new.content #>> '{brand,regulator}', '') else null end,
      'licenceNumber', case when coalesce((new.content #>> '{brand,publishRegulatoryDetails}')::boolean, false) then nullif(new.content #>> '{brand,licenceNumber}', '') else null end,
      'social', case when coalesce((new.content #>> '{brand,publishSocialLinks}')::boolean, false) then pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'facebook', nullif(new.content #>> '{brand,social,facebook}', ''),
        'instagram', nullif(new.content #>> '{brand,social,instagram}', ''),
        'x', nullif(new.content #>> '{brand,social,x}', ''),
        'linkedin', nullif(new.content #>> '{brand,social,linkedin}', ''),
        'youtube', nullif(new.content #>> '{brand,social,youtube}', '')
      )) else null end
    )),
    'seo', pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'siteName', coalesce(nullif(new.content #>> '{seo,siteName}', ''), 'ZYNTH'),
      'defaultTitle', coalesce(nullif(new.content #>> '{seo,defaultTitle}', ''), 'ZYNTH — Structured Saving & Investment Platform'),
      'defaultDescription', coalesce(nullif(new.content #>> '{seo,defaultDescription}', ''), 'Explore ZYNTH, a digital platform for structured saving cycles, portfolio visibility and secure account management.')
    )),
    'pages', coalesce((
      select pg_catalog.jsonb_object_agg(p.key, pg_catalog.jsonb_build_object(
        'title', p.value ->> 'title',
        'description', p.value ->> 'description',
        'body', p.value ->> 'body',
        'published', true
      ))
      from pg_catalog.jsonb_each(coalesce(new.content -> 'pages', '{}'::jsonb)) as p(key, value)
      where coalesce((p.value ->> 'published')::boolean, false) = true
    ), '{}'::jsonb)
  );
  insert into public.zynth_public_site_publication (id, content, updated_at)
  values (true, v_public_content, new.updated_at)
  on conflict (id) do update set content = excluded.content, updated_at = excluded.updated_at;
  return new;
end;
$function$;

drop trigger if exists zynth_sync_public_site_content_trigger on public.zynth_public_site_content;
create trigger zynth_sync_public_site_content_trigger
  after insert or update of content on public.zynth_public_site_content
  for each row execute function public.zynth_sync_public_site_content();
revoke all on function public.zynth_sync_public_site_content() from public, anon, authenticated;
update public.zynth_public_site_content set content = content where id = true;
drop function if exists public.zynth_public_get_site_content();
