"""The line-up: who wears what, whose hair is how. Faces are nobody's (a seed each); outfits, hair, beards, hats and builds follow what docs/bands/README.md says."""
import json, os, sys
OUT = sys.argv[1]
BLK, WHT = '#17171a', '#e6e6e8'
def w(what, color=None, slot='top', **k): d = dict(what=what, slot=slot, **k); d.update(dict(color=color) if color else {}); return d
tee = lambda c, **k: w('toigo_basic_tucked_t-shirt', c, **k); loose = lambda c, **k: w('toigo_basic_tucked_t-shirt', c, over=.10, band=.30, gap=.014, **k); knit = lambda c, **k: w('toigo_fisherman_sweater', c, folds=.5, **k)
shirt = lambda c, **k: w('elvs_male_shirt_untucked_bd1', c, **k); hoodie = lambda c, **k: w('elvs_hooded_sweat_jacket1', c, **{'ref': .5, 'folds': .5, **k}); inner = lambda c, **k: w('toigo_basic_tucked_t-shirt', c, slot='under', **k); tank = lambda c, **k: w('elvs_male_athletic_tank1', c, **k); muscle = lambda c, **k: w('elvs_male_muscle_shirt1', c, over=.085, **k); polo = lambda c, **k: w('namuhekam_male_polo_shirt', c, **k)
coat = lambda c, **k: w('mindfront_cardigan_long_open_front', c, open=1, short=1, **k); suit = lambda c, **k: w('male_elegantsuit01', c, slot='full', white=1, tris=9000, **k); turtle = lambda c, **k: w('mindfront_knitted_sweater_01', c, folds=.5, **k)
jeans = lambda c, **k: w('punkduck_male_classic_jeans', c, slot='legs', **k); slim = lambda c, **k: w('toigo_wool_pants', c, slot='legs', **k); cargo = lambda c, **k: w('cortu_cargo_pants', c, slot='legs', **k); trouser = lambda c, **k: w('elvs_male_trouser_with_chain', c, slot='legs', **k)
boots = lambda c=BLK: w('toigo_ankle_boots_male', c, slot='shoes'); tennis = lambda c=WHT: w('punkduck_tennis_shoes', c, slot='shoes'); high = lambda c=WHT: w('culturalibre_sneakers', c, slot='shoes'); runners = lambda c=BLK: w('punkduck_running_shoes_01', c, slot='shoes'); oxford = lambda c=BLK: w('mindfront_shoes_oxford_male', c, slot='shoes'); chucks = lambda c=BLK: w('elvs_zombie_killer_sneakers', c, slot='shoes', white=1)
cap = lambda c: w('toigo_maga_hat', c, slot='hat', plain=1); flat = lambda c: w('jujube_newsboy_cap', c, slot='hat')
H = lambda style, color, **k: dict(style=style, color=color, **k)
B = lambda style, color, paint=.6, length=0, **k: dict(style=style, color=color, paint=paint, length=length, **k)
PALE, ASIA, DARK, BROWN, MIX = [0, 1, 0], [.85, .15, 0], [0, .05, .95], [0, .3, .7], [.35, .5, .15]
SKINS = dict(young='young_caucasian_male2', young2='young_caucasian_male', mid='middleage_caucasian_male', old='old_caucasian_male', bronze='toigo_light_skin_male_bronze', dark='young_african_male', darkmid='middleage_african_male', asian='young_asian_male', asianmid='middleage_asian_male', fpale='young_caucasian_female', fasian='young_asian_female', fdark='young_african_female')
def who(id, age, skin, race, wear, hair=None, beard=None, gear=(), eyes='#4a3a2a', build=(.6, .47), tall=.52, lead=False, **k):
    r = dict(seed=sum(ord(c) * (i + 3) for i, c in enumerate(id)) % 9973, body=dict(age=age, muscle=build[0], weight=build[1], height=.52 + (tall - .52) * .5, race=race, **({'gender': 0, 'cup': .5} if skin[0] == 'f' else {})), skin=SKINS[skin], eyes=eyes, wear=wear, gear=[list(g) for g in gear])
    if hair: r['hair'] = hair
    if beard: r['beard'] = beard
    if skin == 'bronze' and 'tone' not in k: r['tone'] = [.90, 1.0, 1.10]
    r.update(k); r['lead'] = lead; r['hair_lod'] = 1.0 if lead else .5; r['cloth_tris'] = 7000 if lead else 4500; json.dump(r, open(f'{OUT}/{id}.json', 'w'), indent=1)
sun = lambda kind='aviator', c='#0c0c0e', f='#9a9ca2', **k: ('glasses', dict(kind=kind, colour=c, frame=f, **k)); chain = lambda c='#d9a93c', **k: ('chain', dict(colour=c, **k)); phones = lambda on='ears', c='#17171a': ('headphones', dict(colour=c, on=on)); cuff = lambda side, c, **k: ('cuff', dict(side=side, colour=c, **k)); band = lambda c, **k: ('band', dict(colour=c, **k)); beanie = lambda c: ('beanie', dict(colour=c))
GOLD, SILV = '#d9a93c', '#cdd0d6'
# Linkin Park
who('lp-vox', .55, 'young', PALE, [tee('#0d0d0f'), jeans('#1a1d24'), boots()], H('buzz', '#2a1d14', under=.62), B('stubble', '#2a1d14', .35, dense=.6), [cuff('Left', '#121214', wide=.07)], '#4b3a2c', (.62, .42), .50, True)
who('lp-mc', .54, 'asian', MIX, [shirt('#111114'), jeans('#23272e'), tennis('#d8d8d8')], H('spikes', '#0d0b0b'), B('chin', '#0f0b0a', .8, .006), [('earrings', dict(colour=SILV))], '#2a1a10', (.58, .46), .54, True)
who('lp-gtr', .55, 'young2', PALE, [shirt('#4a4d55'), jeans('#2c3440'), runners()], H('curly', '#2b1d15', length=1.15), B('full', '#2b1d15', .6, .008), [phones()], '#3a2a1c', (.5, .50), .52)
who('lp-bass', .56, 'young2', PALE, [loose('#23262e'), jeans('#39424f'), runners('#3a3a40')], H('short', '#6e4028', length=.6), B('goatee', '#7a4628', .7, .009), (), '#5b6b62', (.6, .52), .60)
who('lp-drums', .56, 'young', PALE, [tee('#1e1f24'), jeans('#2b313b'), runners()], H('short', '#1d1410', length=.8), None, (), '#3a2a1c', (.66, .45))
who('lp-dj', .56, 'asianmid', ASIA, [loose('#1a1b20'), cargo('#2b323d'), runners(), cap('#141416')], H('crop', '#17110f'), B('chin', '#17110f', .8), (), '#2a1a10', (.6, .55))
# Imagine Dragons
who('id-vox', .56, 'bronze', PALE, [tank('#1c1c20'), w('elvs_male_trouser', '#22242a', slot='legs', cut=.30), high('#1c1c20')], H('short', '#40291b', length=.75), B('full', '#4a3021', .55, .004), (), '#5b6b72', (.86, .48), .66, True)
who('id-gtr', .57, 'young2', PALE, [shirt('#2b2c31'), jeans('#24262c'), boots()], H('back', '#3c281b', length=1.3), B('full', '#3c281b', .7, .020), (), '#4a5a52', (.5, .45), .64)
who('id-bass', .58, 'mid', PALE, [shirt('#33424a'), jeans('#22252b'), boots()], H('buzz', '#3a2a20'), B('full', '#3a2a20', .8, .045), [sun('round', '#23262c', '#23262c')], '#4a3a2a', (.6, .52), .60)
who('id-drums', .57, 'young', PALE, [tee('#2a2c32'), slim('#1f2228'), runners()], H('curly', '#2c1d15'), None, (), '#3a2a1c', (.55, .46), .60)
# Queen, Montreal 1981
who('qn-vox', .57, 'bronze', PALE, [w('cortu_jeans_shorts', '#efefeb', slot='legs', folds=.35), tennis('#f2f2f0')], H('slick', '#17100d'), B('moustache', '#1c120d', .9, .009, count=1500), [('scarf', dict(colour='#c3161c')), cuff('Left', '#c3161c', wide=.06), cuff('Right', '#c3161c', wide=.05)], '#2e1f14', (.80, .42), .50, True)
who('qn-gtr', .57, 'young2', PALE, [w('punkduck_lace_up_blouse', '#efece4', folds=.5), slim('#141416'), tennis('#e9e9e6')], H('bigcurls', '#22160f', volume=1.0), None, (), '#5b4a34', (.5, .36), .74)
who('qn-bass', .55, 'young2', PALE, [tee('#3f8fd0'), jeans('#4a90c8'), tennis('#f0f0ee')], H('curly', '#3f2b1f'), None, (), '#4a5a62', (.5, .40), .50)
who('qn-drums', .55, 'young2', PALE, [muscle('#e9e6dc'), slim('#20222a'), tennis('#eeeeee')], H('medium', '#b08a50', tips='#d9bb7c'), None, [cuff('Left', '#e9e6dc'), cuff('Right', '#e9e6dc')], '#56707f', (.6, .42), .54, brows=dict(color='#7a5c38'))
# Coldplay
who('cp-vox', .56, 'young2', PALE, [tee('#2f6f8f'), slim('#3a4250'), tennis('#d8d8da')], H('curly', '#6a4a30', length=.55), B('full', '#6a4c36', .45, .003), [cuff('Left', '#e2543a', wide=.014, at=.86), cuff('Left', '#f0b428', wide=.014, at=.80), cuff('Left', '#3aa06a', wide=.014, at=.74)], '#60798a', (.62, .42), .62, True, brows=dict(color='#5a4028'))
who('cp-gtr', .57, 'young2', PALE, [shirt('#2c3038'), jeans('#2b313b'), runners(), cap('#23303f')], H('crop', '#5c4a3c'), B('full', '#5c4a3c', .5, .003), (), '#6a7a80', (.55, .48), .58)
who('cp-bass', .57, 'young', PALE, [shirt('#2a3b33'), slim('#2a2f38'), boots()], H('short', '#35241a', length=1.15), B('full', '#35241a', .6, .004), (), '#4a5a4a', (.6, .44), .56)
who('cp-drums', .58, 'mid', PALE, [tee('#cfc6b2'), jeans('#353b46'), runners()], H('crop', '#6a5038'), None, (), '#6a7a80', (.66, .52), .60)
# Black Sabbath
who('bs-vox', .82, 'old', PALE, [turtle('#131316'), coat('#101013'), slim('#121214'), boots()], H('long', '#1d1310', length=.75, recede=.3), None, [sun('round', '#27305c', '#b8bac0'), chain(SILV, drop=.20, hang='cross')], '#6a7a80', (.45, .50), .48, True)
who('bs-gtr', .80, 'old', PALE, [shirt('#1d1d21'), slim('#1b1b1f'), boots()], H('medium', '#231b18', length=.85, grey=.15), B('goatee', '#2a221f', .7, .009, grey=.4), [sun('aviator', '#3b2f2a', '#8a8c90'), chain(SILV, drop=.20, hang='cross')], '#4a3a2a', (.5, .48), .56)
who('bs-bass', .81, 'old', PALE, [shirt('#1f1f24'), slim('#1c1c20'), boots()], H('long', '#a8a199', length=.60, grey=.5), B('goatee', '#b9b3ab', .5, .010, grey=.5), (), '#6a7a80', (.45, .44), .52, brows=dict(color='#8a847c'))
who('bs-drums', .82, 'old', PALE, [tee('#1c1c21'), jeans('#1c1c20'), runners()], H('medium', '#cbc7c1', length=.8, recede=.6, grey=.6), B('full', '#d3cfc9', .5, .016, grey=.6), (), '#7a8a90', (.45, .62), .48, brows=dict(color='#a8a29a'))
# AC/DC
who('ac-vox', .80, 'old', PALE, [muscle('#1b1b1f'), jeans('#34465c'), runners(), flat('#17171a')], H('curly', '#5a4a3c', length=1.1, grey=.4), None, (), '#7a8a90', (.72, .46), .40, True)
who('ac-lead', .76, 'mid', PALE, [w('male_elegantsuit01', '#560e17', slot='full', white=1, cut=.33, tris=9000), tennis('#1a1a1c'), cap('#560e17')], H('medium', '#a59c92', length=.75, grey=.5), None, (), '#6a7a80', (.45, .36), .34, True, brows=dict(color='#6a625a'))
who('ac-rhy', .74, 'mid', PALE, [loose('#23262c'), jeans('#2c3644'), runners()], H('medium', '#8b867f', length=.8, grey=.4), None, (), '#6a7a80', (.5, .46), .42, brows=dict(color='#5a544c'))
who('ac-bass', .66, 'mid', PALE, [shirt('#232429'), jeans('#2c3644'), boots()], H('medium', '#2e2019', length=.8), B('stubble', '#33251c', .45), (), '#4a5a62', (.6, .48), .58)
who('ac-drums', .66, 'mid', PALE, [tee('#1d1e23'), jeans('#262d38'), runners()], H('crop', '#4a3626'), None, (), '#5a6a72', (.66, .5))
# Metallica
who('mt-vox', .70, 'mid', PALE, [muscle('#1a1a1e'), jeans('#1d1e22'), boots()], H('slick', '#857a6e', length=.9, grey=.45), B('goatee', '#8a8076', .7, .012, grey=.4), [cuff('Right', '#1a1a1c', wide=.08), cuff('Left', '#1a1a1c', wide=.06)], '#6a86a0', (.82, .52), .70, True, brows=dict(color='#5c5248'))
who('mt-lead', .69, 'bronze', MIX, [muscle('#1f2025'), slim('#1a1a1e'), boots()], H('bigcurls', '#2a2220', length=.75, grey=.35), B('goatee', '#3a322e', .55, 0, grey=.3), (), '#2e1f14', (.62, .40), .48, True)
who('mt-bass', .68, 'bronze', MIX, [muscle('#1c1c21'), w('cortu_cargo_pants', '#23252b', slot='legs', cut=.16), runners()], H('long', '#120e0d', length=.9), None, (), '#2a1a10', (.86, .58), .52)
who('mt-drums', .69, 'mid', PALE, [tee('#18181c'), slim('#1c1c20'), runners()], H('slick', '#5a493d', length=.45, recede=.7), B('stubble', '#5d5047', .35), (), '#5a6a5a', (.6, .44), .46)
# Guns N' Roses
who('gr-vox', .67, 'mid', PALE, [shirt('#26262b'), jeans('#3a4657'), boots()], H('long', '#9a5a30', tips='#b97a48', length=.72), B('goatee', '#8a5230', .5), [band('#b3202a', wide=.045, gap=.016), sun('aviator', '#141416', '#b89a4a'), chain(SILV, drop=.2, hang='cross')], '#6a8a7a', (.62, .52), .52, True, brows=dict(color='#7a4a2a'))
who('gr-lead', .66, 'bronze', BROWN, [muscle('#1c1c20'), trouser('#1d1d21'), boots()], H('bigcurls', '#14100f'), None, [('tophat', dict(colour='#0f0f11', trim='#9a9ca2')), sun('aviator'), cuff('Left', '#141416', wide=.06), cuff('Right', '#141416', wide=.06), chain(SILV, drop=.2, hang='disc')], '#2a1a10', (.72, .48), .56, True, tone=[.92, .86, .80])
who('gr-bass', .67, 'mid', PALE, [muscle('#1f1f24'), slim('#1e1f24'), boots()], H('messy', '#cdae72', tips='#e4cf9c'), None, [cuff('Right', '#141416')], '#5c7280', (.7, .36), .68, brows=dict(color='#8a7048'))
who('gr-rhy', .60, 'young', PALE, [shirt('#31323a'), slim('#1f2025'), boots()], H('messy', '#1b1412', length=1.5), None, (), '#3a2a1c', (.5, .42), .56)
who('gr-keys', .68, 'mid', PALE, [shirt('#3a2326'), jeans('#23252b'), boots()], H('medium', '#3b291f'), B('moustache', '#3b291f', .8, .009, count=1300), (), '#4a5a62', (.55, .50), .54)
who('gr-synth', .52, 'fpale', PALE, [w('mindfront_tank_top_01', '#2a2a30'), w('punkduck_female_tight_jeans', '#1b1c22', slot='legs'), w('toigo_ankle_boots_female', '#141416', slot='shoes')], H('long', '#234f8c', tips='#4aa3c9', length=.75), None, (), '#5a6a5a', (.5, .42), .50, brows=dict(color='#2a2622', thick=.7))
who('gr-drums', .58, 'young2', PALE, [loose('#26262b'), jeans('#2b2d33'), runners()], H('medium', '#4a3222'), None, (), '#5a6a72', (.62, .46), .56)
# Foo Fighters
who('ff-vox', .64, 'mid', PALE, [shirt('#1a1a1e'), jeans('#23262d'), boots()], H('long', '#1e1512', part=.012, length=.68), B('full', '#1e1512', .8, .020), (), '#3a2a1c', (.66, .46), .64, True)
who('ff-gtr', .63, 'mid', PALE, [shirt('#4a4038'), jeans('#2e3947'), boots()], H('messy', '#a39a90', length=1.1, grey=.4), None, (), '#6a7a80', (.55, .42), .56, brows=dict(color='#6a625a'))
who('ff-gtr2', .70, 'mid', PALE, [shirt('#39424a'), jeans('#2c3644'), boots()], H('messy', '#4f3827'), None, (), '#4a3a2a', (.5, .50), .56)
who('ff-bass', .64, 'mid', PALE, [shirt('#4d5a66'), jeans('#2b2d33'), runners()], H('crop', '#644c38', length=1.2, recede=.6), None, (), '#6a8090', (.5, .42), .54)
who('ff-keys', .66, 'mid', PALE, [shirt('#51433a'), jeans('#2a2c32'), boots()], H('curly', '#241914', length=1.4), B('full', '#2a1e18', .8, .020), (), '#3a2a1c', (.5, .50), .56)
who('ff-drums', .57, 'young', PALE, [tee('#23242a'), jeans('#2c3440'), runners()], H('short', '#1d1411'), None, (), '#3a2a1c', (.66, .44), .56)
# Red Hot Chili Peppers
who('rh-vox', .66, 'bronze', PALE, [w('elvs_male_trouser', '#1b1b1f', slot='legs', cut=.24), high('#1b1b1f')], H('medium', '#17110f', length=.62), B('moustache', '#1c1411', .85, .010, count=1500), (), '#3a2a1c', (.88, .40), .50, True)
who('rh-bass', .67, 'mid', PALE, [w('elvs_male_trouser', '#2a3f78', slot='legs', cut=.24), high('#c23b2e')], H('spikes', '#2f74b4', tips='#5fb0e0'), None, [chain(SILV, drop=.16, hang='tag')], '#5c7280', (.82, .38), .40, brows=dict(color='#4a3a2c'))
who('rh-gtr', .62, 'mid', PALE, [shirt('#6a5a44'), slim('#2a2c33'), boots('#5a4634')], H('medium', '#3b2a1e', part=.015), B('full', '#3b2a1e', .55, .004), (), '#4a3a2a', (.5, .42), .56)
who('rh-drums', .67, 'mid', PALE, [muscle('#8d2a24'), jeans('#2c3440'), runners(), cap('#17171a')], H('crop', '#5a4636'), None, (), '#6a8090', (.78, .60), .78)
# Eminem
who('em-vox', .62, 'young2', PALE, [loose('#e6e6e8'), jeans('#2a3750'), high('#e6e6e8')], H('caesar', '#c9ad7c'), None, [chain(SILV, drop=.17, hang='tag'), cuff('Left', '#1a1a1c', wide=.03, rough=.4)], '#60798a', (.62, .42), .46, True, brows=dict(color='#8a7048'))
who('em-hype', .60, 'darkmid', DARK, [hoodie('#1a1a1e'), inner('#c9cacd'), cargo('#202127'), high('#e8e8ea'), cap('#1c1d23')], H('buzz', '#0e0b0a'), B('full', '#0e0b0a', .8, .009), [chain(SILV, drop=.24, hang='disc')], '#241610', (.66, .58), .58)
who('em-dj', .60, 'mid', PALE, [hoodie('#1d2024'), inner('#8f9296'), jeans('#1c1d22'), runners(), cap('#2b3a2c')], H('crop', '#4a3323'), B('full', '#4a3323', .7, .008), [phones('neck')], '#5a6a5a', (.55, .50), .46)
# the house players behind the rappers
who('rp-gtr', .58, 'dark', BROWN, [shirt('#1c1d22'), jeans('#22242b'), high('#e4e4e6')], H('locs', '#120e0c', length=.8), None, (), '#241610', (.62, .46), .56)
who('rp-keys', .62, 'darkmid', DARK, [shirt('#1b1c21'), slim('#1b1c21'), oxford()], H('buzz', '#0e0b0a', fade=.5), B('goatee', '#0e0b0a', .7), [sun('square', '#111111', '#111111', clear=True)], '#241610', (.55, .50), .54)
who('rp-bass', .60, 'dark', DARK, [hoodie('#2a2c33'), inner('#7c1f24'), jeans('#1b1c21'), high('#e4e4e6')], H('afro', '#120e0c', length=.7), None, (), '#241610', (.6, .48), .60)
who('rp-drums1', .57, 'dark', BROWN, [tee('#1b1c20'), cargo('#1f2026'), high()], H('rows', '#0d0a09'), B('goatee', '#0d0a09', .6), (), '#241610', (.76, .48), .56)
who('rp-drums2', .60, 'darkmid', DARK, [muscle('#1a1a1e'), cargo('#1f2026'), high(), cap('#17171a')], H('buzz', '#0d0b0b'), B('full', '#0d0b0b', .8, .007), (), '#241610', (.78, .56), .58)
who('rp-dj', .56, 'dark', BROWN, [hoodie('#17181c'), inner('#d5d6d9'), jeans('#1f2026'), high('#e4e4e6'), cap('#1c1d23')], H('buzz', '#0d0b0b'), B('stubble', '#0d0b0b', .5), [phones('neck')], '#241610', (.58, .46), .54)
# JAY-Z, Kendrick Lamar, Nas
who('jz-vox', .66, 'darkmid', DARK, [loose('#121214'), jeans('#17171a'), high('#e4e4e6'), cap('#16161a')], H('buzz', '#0e0b0a'), B('stubble', '#0e0b0a', .4), [chain(GOLD, drop=.26, size=.0045, hang='disc', hangSize=.030), chain(GOLD, drop=.18, size=.0035, hang='none')], '#241610', (.6, .54), .68, True)
who('jz-keys', .64, 'darkmid', BROWN, [loose('#131315'), jeans('#17171a'), oxford()], H('buzz', '#0d0b0b'), B('full', '#0d0b0b', .75, .005), [sun('aviator', '#111111', '#111111')], '#241610', (.66, .66), .54)
who('kl-vox', .57, 'dark', DARK, [w('male_casualsuit05', '#111d3a', slot='full', white=0, keepLegs='#8fa6bf', tris=8000), high('#17171a'), cap('#141b30')], H('locs', '#0d0b0b', length=.62), B('goatee', '#0d0b0b', .7, .007), [chain(SILV, drop=.17, hang='disc')], '#241610', (.6, .44), .34, True)
who('kl-dan1', .52, 'dark', DARK, [hoodie('#b5161c'), inner('#e4e4e6'), cargo('#b5161c'), high('#f0f0f0')], H('buzz', '#0d0b0b'), None, [beanie('#b5161c')], '#241610', (.7, .42), .56)
who('kl-dan2', .52, 'dark', BROWN, [hoodie('#e9eaec'), inner('#d8d9dc'), cargo('#e9eaec'), high('#f4f4f4')], H('rows', '#0d0b0b'), None, (), '#241610', (.7, .42), .58)
who('kl-dan3', .52, 'dark', DARK, [hoodie('#1b3a8c'), inner('#e4e4e6'), cargo('#1b3a8c'), high('#f0f0f0')], H('buzz', '#0d0b0b'), None, [beanie('#1b3a8c')], '#241610', (.7, .44), .56)
who('kl-dan4', .5, 'fdark', BROWN, [w('punkduck_sleeveless_crop_top', '#b5161c'), w('punkduck_female_tight_jeans', '#b5161c', slot='legs'), high('#f0f0f0')], H('slick', '#0d0b0b', length=.7), None, (), '#241610', (.6, .42), .54, brows=dict(color='#0d0b0b', thick=.7))
who('ns-vox', .60, 'darkmid', DARK, [w('male_casualsuit05', '#1b1c20', slot='full', keepLegs='#23262e', tris=8000), high('#d8d8da')], H('buzz', '#0d0b0b', fade=.55), B('goatee', '#0d0b0b', .75), [chain(GOLD, drop=.24, hang='cross')], '#241610', (.6, .44), .54, True)
who('ns-dj', .58, 'dark', BROWN, [hoodie('#20262a'), inner('#c4a24a'), jeans('#1c1d22'), high('#e4e4e6'), cap('#16301f')], H('buzz', '#0d0b0b'), B('stubble', '#0d0b0b', .5), [phones('neck')], '#241610', (.6, .54), .52)
# 2Pac, The Notorious B.I.G.
who('tp-vox', .54, 'dark', BROWN, [tank('#eceae4'), cargo('#e6e4dd'), high('#e8e8ea')], None, B('goatee', '#0d0b0b', .7), [band('#e9e9ec', wide=.045, knot=True), chain(GOLD, drop=.22, size=.0042, hang='disc', hangSize=.030)], '#1f130d', (.78, .40), .54, True, bald=True)
who('tp-out1', .55, 'dark', DARK, [loose('#17171a'), cargo('#2a2d35'), high('#e4e4e6')], H('buzz', '#0d0b0b'), B('stubble', '#0d0b0b', .5), [beanie('#141416')], '#241610', (.68, .52), .58)
who('tp-out2', .56, 'darkmid', DARK, [loose('#e9e7e0'), jeans('#1d1e23'), high('#1a1a1c')], H('buzz', '#0d0b0b'), B('goatee', '#0d0b0b', .7), [band('#15151a', wide=.05, knot=True)], '#241610', (.66, .56), .56)
who('bg-vox', .55, 'darkmid', DARK, [w('mindfront_knitted_sweater_02', '#1f4fd0', folds=.5), jeans('#1c1c21'), boots('#8a5a33'), flat('#e4dfd2')], H('buzz', '#0d0b0b'), B('moustache', '#0d0b0b', .55), [sun('round', '#17110d', '#c9a13c'), chain(GOLD, drop=.24, size=.005, hang='cross', hangSize=.030)], '#1f130d', (.55, .98), .74, True)
who('bg-puff', .54, 'dark', BROWN, [shirt('#141416'), slim('#141416'), high('#e4e4e6')], H('buzz', '#0d0b0b', fade=.4), B('goatee', '#0d0b0b', .5), [sun('round', '#101012', '#101012'), chain(SILV, drop=.2, hang='cross')], '#241610', (.64, .44), .54)
who('bg-cease', .52, 'dark', DARK, [loose('#8c1f22'), jeans('#2a3140'), boots('#c9a066'), cap('#1c1d23')], H('buzz', '#0d0b0b'), None, [chain(GOLD, drop=.2, hang='disc')], '#241610', (.56, .42), .36)
who('bg-dj', .60, 'darkmid', DARK, [loose('#e9e7e0'), jeans('#2a3140'), high(), cap('#1c1d23')], H('buzz', '#0d0b0b'), B('goatee', '#0d0b0b', .7), [phones('neck')], '#1f130d', (.5, .95), .54)
# Lil Wayne, Drake, Snoop Dogg, Nicki Minaj, 50 Cent
who('lw-vox', .57, 'dark', BROWN, [loose('#ececec'), jeans('#1c1d22'), high('#c81f24')], H('locs', '#1a1210', tips='#5a3a22', length=2.0), B('goatee', '#0d0b0b', .65), [beanie('#101012'), sun('round', '#111111', '#111111'), chain(SILV, drop=.26, size=.0042, hang='disc')], '#241610', (.6, .36), .34, True)
who('dr-vox', .57, 'bronze', BROWN, [loose('#17181b'), cargo('#23252b'), high('#e8e8ea')], H('buzz', '#120d0b', fade=.45, under=.7), B('full', '#120d0b', .9, .006), [chain(SILV, drop=.18, hang='tag')], '#3a2417', (.74, .52), .64, True, tone=[.74, .74, .76])
who('sd-vox', .64, 'darkmid', DARK, [hoodie('#b39a6b'), inner('#ebebed'), cargo('#a98f60'), high('#f0f0f0')], H('rows', '#0f0b0a', rows=10, length=2.2), B('goatee', '#0d0b0b', .7, .007), [sun('round', '#101012', '#101012'), chain(GOLD, drop=.24, hang='disc')], '#241610', (.5, .30), .82, True)
who('nm-vox', .52, 'fdark', BROWN, [w('toigo_bodice-style_top', '#ff4aa4', folds=.5), w('cortu_jeans_shorts', '#ff6ab8', slot='legs', folds=.5), w('scailman_gogo_platform_boots', '#ff5fb0', slot='shoes', folds=.4)], H('long', '#ff7dbd', length=1.25, part=0, volume=.4), None, [('earrings', dict(colour='#ff9ccc'))], '#2e1c12', (.5, .52), .34, True, brows=dict(color='#2a1a16', thick=.75), tone=[1.12, 1.08, 1.06])
who('nm-dan1', .5, 'fdark', BROWN, [w('punkduck_high_neck_crop_top', '#1b1b20', folds=.4), w('elvs_disco_pants_skinny', '#ff4fa3', slot='legs', folds=.4), high('#f0f0f0')], H('slick', '#0d0b0b', length=.8), None, (), '#241610', (.6, .42), .56, brows=dict(color='#0d0b0b', thick=.7))
who('nm-dan2', .5, 'fpale', MIX, [w('punkduck_high_neck_crop_top', '#ff7fbd', folds=.4), w('cortu_jeans_shorts', '#1b1b20', slot='legs'), high('#1b1b20')], H('long', '#2a1a12', length=.8), None, (), '#3a2a1c', (.6, .42), .56, brows=dict(color='#2a1a12', thick=.7))
who('fc-vox', .58, 'darkmid', DARK, [tank('#17171a'), jeans('#1f2229'), high('#e8e8ea'), cap('#1c1d23')], H('buzz', '#0d0b0b'), B('full', '#0d0b0b', .7), [chain(SILV, drop=.26, size=.0050, hang='cross', hangSize=.034)], '#1f130d', (.98, .58), .64, True)
who('fc-hype1', .57, 'dark', DARK, [hoodie('#23252b'), inner('#e0e0e3'), jeans('#23262e'), high('#e4e4e6'), cap('#e6e6e8')], H('buzz', '#0d0b0b'), None, [chain(SILV, drop=.22, hang='disc')], '#241610', (.62, .46), .56)
who('fc-hype2', .58, 'darkmid', BROWN, [hoodie('#1c1c21'), inner('#b9babd'), cargo('#1c1c21'), high('#e4e4e6')], H('buzz', '#0d0b0b'), B('full', '#0d0b0b', .8, .010), [beanie('#15151a')], '#241610', (.72, .60), .58)
# the DJs
who('dj-garrix', .54, 'young2', PALE, [tee('#17171a'), jeans('#1b1c21'), tennis('#e6e6e6')], H('quiff', '#6b4c33', tips='#8a6744'), None, [phones()], '#56707f', (.6, .42), .56, True)
who('dj-guetta', .68, 'bronze', PALE, [muscle('#141417'), slim('#1a1b20'), boots()], H('medium', '#a98a55', tips='#cdb079', part=.01, length=1.1), B('stubble', '#8a7356', .5), (), '#56707f', (.58, .38), .58, True, brows=dict(color='#7a6040'))
who('dj-tiesto', .66, 'mid', PALE, [shirt('#17181c'), jeans('#1f2229'), tennis('#d8d8da')], H('short', '#5f4936', length=.7), B('stubble', '#6a5848', .45), [phones()], '#56707f', (.58, .48), .60, True)
who('dj-armin', .64, 'young2', PALE, [shirt('#1b1f2b'), jeans('#1d2430'), tennis('#d8d8da')], H('side', '#523a28', length=.7), None, [phones()], '#6a7a80', (.56, .46), .56, True)
who('dj-witte', .54, 'fpale', PALE, [w('mindfront_tank_top_01', '#101012'), w('punkduck_female_tight_jeans', '#141416', slot='legs'), w('toigo_ankle_boots_female', '#101012', slot='shoes')], H('long', '#2a1d16', length=.72, part=0), None, (), '#6a8090', (.5, .40), .54, True, brows=dict(color='#2a1d16', thick=.75))
who('dj-avicii', .53, 'young2', PALE, [w('elvs_male_shirt_untucked_bd1', '#b8322c'), jeans('#28303e'), tennis('#e6e6e6'), cap('#1b1b20')], H('short', '#a3834f', length=.5), B('stubble', '#a3834f', .5), [phones()], '#5c7280', (.52, .40), .56, True, brows=dict(color='#8a6e44'))
who('dj-harris', .58, 'young2', PALE, [shirt('#e9e8e4'), slim('#1b1d23'), boots()], H('side', '#59402b', length=.85), B('full', '#5a422e', .6, .004), (), '#6a86a0', (.70, .42), .84, True)
who('dj-gou', .54, 'fasian', ASIA, [w('punkduck_v_neck_top', '#e858b4', folds=.5), w('punkduck_female_tight_jeans', '#17171b', slot='legs'), w('toigo_ankle_boots_female', '#141416', slot='shoes')], H('long', '#120e0f', part=0), None, (), '#2a1a10', (.5, .40), .54, True, brows=dict(color='#1a1412', thick=.75))
who('dj-fred', .56, 'young2', PALE, [loose('#2f3b35'), jeans('#2c3644'), tennis('#d8d8da')], H('curly', '#4a3525', length=.5), B('stubble', '#4a3525', .55), [phones()], '#5a6a5a', (.52, .42), .54, True)
who('dj-skrillex', .57, 'young', PALE, [muscle('#121214'), slim('#141417'), boots()], H('long', '#120f0e', part=-.045, length=.75, shaved=-1), B('stubble', '#1a1412', .4), [sun('square', '#111111', '#0c0c0e', clear=True)], '#3a2a1c', (.5, .36), .38, True)
who('dj-mello', .55, 'young2', PALE, [hoodie('#f4f4f6', folds=.45), inner('#ececef'), slim('#f2f2f5', folds=.45), tennis('#f4f4f6')], None, None, [('bucket', dict(colour='#f7f7fa'))], '#56707f', (.58, .44), .56, True)
