-- Pasa Atelier (Phase 2): Cosmetics Catalog Seed & Bundle-Aware equip_cosmetic RPC

-- Ensure default items and paid Atelier collection exist with authoritative prices
insert into public.cosmetics_catalog (
  id, category, name, description, price_inr_paise, price_usdc_micro, asset_config, is_default, is_active
)
values
  -- Free Defaults
  (
    'classic_sandstone',
    'board_theme',
    'Classic Sandstone',
    'Warm Sandstone & Terracotta squares with carved wooden border.',
    0, 0,
    '{"light":"#E8D5B5","dark":"#9C734B","grain":"sandstone"}'::jsonb,
    true, true
  ),
  (
    'carved_ivory',
    'stick_skin',
    'Carved Ivory Pashaka',
    'Hand-Carved Ivory Pashaka with Sindoor inlay and ebony pips.',
    0, 0,
    '{"body":"#F2E8D5","bevel":"#D8C7A8"}'::jsonb,
    true, true
  ),
  (
    'traditional_carved',
    'piece_set',
    'Traditional Carved',
    'Classical Tithitattva Woodblock Silhouettes on mineral pigment plinths.',
    0, 0,
    '{"glyphFill":"#FAF6EE"}'::jsonb,
    true, true
  ),
  (
    'classic',
    'flourish',
    'Classic Capture & Woodblock',
    'Standard Capture Ring & Sandalwood-Ivory Clack acoustics.',
    0, 0,
    '{"bundleCategories":["flourish","sound_pack"]}'::jsonb,
    true, true
  ),
  (
    'none',
    'avatar_frame',
    'No Frame',
    'Clean unframed player crest.',
    0, 0,
    '{}'::jsonb,
    true, true
  ),

  -- Paid Board Themes
  (
    'obsidian_brass',
    'board_theme',
    'Obsidian & Brushed Brass',
    'Honed volcanic basalt squares framed in antique temple brass.',
    14900, 2000000,
    '{"light":"#2A2B30","dark":"#18191D","grain":"brushed_metal"}'::jsonb,
    false, true
  ),
  (
    'sumi_ink_paper',
    'board_theme',
    'Raw Cotton Paper & Sumi Ink',
    'Handmade rag paper squares paired with weathered sumi-ink mineral wash.',
    14900, 2000000,
    '{"light":"#EFECE6","dark":"#B5B0A6","grain":"cotton_paper"}'::jsonb,
    false, true
  ),
  (
    'rosewood_ivory',
    'board_theme',
    'Malabar Rosewood & Ivory',
    'Deep oiled Malabar rosewood inlaid with warm aged ivory.',
    19900, 2500000,
    '{"light":"#F4ECE1","dark":"#6D2E28","grain":"rosewood"}'::jsonb,
    false, true
  ),

  -- Paid Oblong Pashaka Stick Skins
  (
    'brushed_brass',
    'stick_skin',
    'Engraved Temple Brass',
    'Cast temple brass oblong Pashaka stick with deep engraved pips.',
    9900, 1250000,
    '{"body":"#CFA04E","bevel":"#9C7129"}'::jsonb,
    false, true
  ),
  (
    'gold_rosewood',
    'stick_skin',
    'Gold-Inlaid Rosewood',
    'Burnished Malabar rosewood stick with 24k gold-leaf pip inlays.',
    12900, 1500000,
    '{"body":"#5D231E","bevel":"#3B1410"}'::jsonb,
    false, true
  ),

  -- Paid Piece Sets
  (
    'minimal_war_room',
    'piece_set',
    'Tactical War-Room Geometry',
    'Crisp geometric command tokens for high-speed tournament reading.',
    19900, 2500000,
    '{"glyphFill":"#F4F4F5"}'::jsonb,
    false, true
  ),
  (
    'gilded_royal',
    'piece_set',
    'Matte Obsidian & Gold-Leaf Filigree',
    'Gold-leaf Chhatri silhouettes set into deep matte obsidian seat plinths.',
    24900, 3000000,
    '{"glyphFill":"#F6D77B","plinthVariant":"obsidian_filigree"}'::jsonb,
    false, true
  ),
  (
    'ganga_terracotta',
    'piece_set',
    'Sun-Baked Clay & Chiseled Relief',
    'Artisanal sun-baked Ganga terracotta tokens with chiseled cream ochre relief.',
    19900, 2500000,
    '{"glyphFill":"#FDF1DA","plinthVariant":"terracotta_relief"}'::jsonb,
    false, true
  ),

  -- Paid Flourish & Sound Pack Bundle
  (
    'vrihannauka_wave',
    'flourish',
    'Ganga Ripple & Conch Chime',
    'Luminous Ganga ripple wave for Vrihannauka & Sinhasana + temple shankha harmonics.',
    9900, 1250000,
    '{"bundleCategories":["flourish","sound_pack"]}'::jsonb,
    false, true
  )
on conflict (id) do update set
  category = excluded.category,
  name = excluded.name,
  description = excluded.description,
  price_inr_paise = excluded.price_inr_paise,
  price_usdc_micro = excluded.price_usdc_micro,
  asset_config = excluded.asset_config,
  is_default = excluded.is_default,
  is_active = excluded.is_active;

-- Upgrade equip_cosmetic RPC to atomically handle both single categories and audio-visual bundles
create or replace function public.equip_cosmetic(p_cosmetic_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_category text;
  v_asset_config jsonb;
  v_is_default boolean;
  v_owned boolean;
  v_cat text;
  v_loadout_key text;
  v_current_loadout jsonb;
  v_categories text[];
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select category, asset_config, is_default
  into v_category, v_asset_config, v_is_default
  from public.cosmetics_catalog
  where id = p_cosmetic_id and is_active = true;

  if v_category is null then
    raise exception 'Cosmetic item not found or inactive';
  end if;

  if not v_is_default then
    select exists (
      select 1 from public.user_inventory
      where user_id = v_uid and cosmetic_id = p_cosmetic_id
    ) into v_owned;

    if not v_owned then
      raise exception 'Cosmetic item not owned';
    end if;
  end if;

  select equipped_loadout
  into v_current_loadout
  from public.users
  where id = v_uid
  for update;

  if v_asset_config ? 'bundleCategories' and jsonb_typeof(v_asset_config->'bundleCategories') = 'array' then
    select array_agg(elem)
    into v_categories
    from jsonb_array_elements_text(v_asset_config->'bundleCategories') as elem;
  else
    v_categories := array[v_category];
  end if;

  foreach v_cat in array v_categories loop
    v_loadout_key := case v_cat
      when 'board_theme' then 'boardTheme'
      when 'stick_skin' then 'stickSkin'
      when 'piece_set' then 'pieceSet'
      when 'flourish' then 'flourish'
      when 'sound_pack' then 'soundPack'
      when 'avatar_frame' then 'avatarFrame'
      else null
    end;

    if v_loadout_key is not null then
      v_current_loadout := jsonb_set(v_current_loadout, array[v_loadout_key], to_jsonb(p_cosmetic_id), true);
    end if;
  end loop;

  update public.users
  set
    equipped_loadout = v_current_loadout,
    updated_at = now()
  where id = v_uid;

  return v_current_loadout;
end;
$$;

revoke all on function public.equip_cosmetic(text) from public;
grant execute on function public.equip_cosmetic(text) to authenticated;
