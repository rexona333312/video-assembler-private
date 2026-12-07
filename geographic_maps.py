"""Real lon/lat maps. Modern boundaries are bundled; historical shapes must be supplied."""
import hashlib
import json
import math
from functools import lru_cache
from pathlib import Path
from next_reference_templates import text

DATA = Path(__file__).parent / 'assets/geodata/countries.geojson'
MAP_NAMES = {'map_geographic', 'map_annotations'}
# Skins follow the episode theme (GeographicMap.jsx MAP_SKINS); geo.skin may name one explicitly.
MAP_SKINS = ('neutral', 'horror', 'paleo', 'celebrity')
MAX_PITCH = 68
# Camera behaviour instead of one learned move. Each preset builds keyframes from the map's own points.
CAMERA_PRESETS = {
    'tactical_topdown': 'почти плоский вид сверху (pitch 0–10): чёткая линия маршрута, расстояния и границы',
    'low_terrain_flyover': 'низкий кинематографичный облёт рельефа (pitch 55–68) вдоль маршрута или к точке',
    'regional_zoom': 'быстрый нырок от региона/страны к конкретной точке',
    'slow_orbit': 'плавный обход точки по bearing с минимальным зумом',
}
# Scene role → two fitting behaviours; the episode seed picks one, so episodes differ on the same role.
_ROLE_PRESETS = {'impact': ('regional_zoom', 'low_terrain_flyover'), 'emphasis': ('low_terrain_flyover', 'slow_orbit'),
                 'context': ('tactical_topdown', 'slow_orbit'), 'breather': ('slow_orbit', 'tactical_topdown')}


def is_geo_scene(scene):
    return scene.get('template') == 'map_geographic' or (scene.get('template') in MAP_NAMES and 'geo' in scene.get('params', {}))


def coordinate(value):
    if not isinstance(value, list) or len(value) != 2 or any(isinstance(v, bool) or not isinstance(v, (int,float)) or not math.isfinite(v) for v in value) or not (-180 <= value[0] <= 180 and -85 <= value[1] <= 85):
        raise ValueError('Карта: координаты [долгота,широта], долгота ±180, широта ±85')
    return value


@lru_cache(maxsize=1)
def countries():
    return json.loads(DATA.read_text())['features']


def _unit(*parts):
    digest = hashlib.sha256('|'.join(map(str, parts)).encode()).digest()
    return int.from_bytes(digest[:8], 'big') / 2**64


def _country_points(code):
    feature = next((f for f in countries() if f['properties']['code'] == code), None)
    if not feature:
        return []
    geometry = feature['geometry']
    polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
    # The largest ring is the mainland: islands and overseas parts must not stretch the camera across an ocean.
    ring = max((poly[0] for poly in polygons), key=len)
    return [list(point) for point in ring]


def map_points(p):
    """Every place the map shows: markers, routes, regions; highlighted countries only when nothing finer is given."""
    points = [row.get('position') for row in p.get('markers', []) if isinstance(row, dict)]
    for key in ('routes', 'regions'):
        points += [xy for row in p.get(key, []) if isinstance(row, dict) for xy in (row.get('points') or [])]
    if 'focus' in p:
        points.append(p['focus'])
    points = [xy for xy in points if isinstance(xy, list) and len(xy) == 2]
    if not points:
        points = [xy for row in p.get('highlights', []) if isinstance(row, dict) for xy in _country_points(row.get('country'))]
    return points


def _fit(points):
    """Centre and zoom that hold the points in about 45 % of a 1920-px frame (256-px tiles)."""
    lons, lats = [xy[0] for xy in points], [xy[1] for xy in points]
    centre = [(min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2]
    span = max(max(lons) - min(lons), (max(lats) - min(lats)) * 1.6)
    zoom = 8.0 if span < 1e-3 else math.log2(.45 * 1920 * 360 / 256 / span)
    # Beyond ~10.5 the 500 m imagery and the terrain tiles turn soft.
    return centre, max(2.0, min(10.5, zoom))


def choose_camera_preset(p, energy=None, seed=0):
    if p.get('camera_preset'):
        return p['camera_preset']
    options = _ROLE_PRESETS.get(energy or 'context', _ROLE_PRESETS['context'])
    if p.get('mode', 'terrain') == 'flat':
        # Without relief a low flyover or an orbit shows nothing; keep the readable behaviours.
        options = ('regional_zoom', 'tactical_topdown') if (energy in ('impact', 'emphasis')) else ('tactical_topdown', 'regional_zoom')
    if p.get('routes') and energy in (None, 'context', 'breather'):
        return 'tactical_topdown'  # a route is read best from above
    key = json.dumps({k: p.get(k) for k in ('title', 'markers', 'routes', 'regions', 'highlights')}, sort_keys=True,
                     ensure_ascii=False)
    return options[0] if _unit(seed, 'map-camera', key) < .6 else options[1]


def camera_preset(name, p, frames, seed=0):
    """Keyframes of a camera behaviour around the map's own points; pitch is clamped for flat maps by the renderer."""
    points = map_points(p)
    if not points:
        raise ValueError('Карта: для camera_preset нужны markers/routes/regions/highlights или geo.focus')
    centre, zoom = _fit(points)
    last = frames - 1
    turn = round(-24 + 48 * _unit(seed, 'map-bearing', centre), 1)
    if name == 'tactical_topdown':
        keys = [(0, centre, zoom - .25, 0, 0), (last, centre, zoom + .12, 8, 0)]
    elif name == 'low_terrain_flyover':
        # Approach the place low over the relief: start a little before it along the heading and glide in.
        heading = math.radians(turn)
        step = 360 / 2 ** (zoom + 1.2) * .35
        start = [centre[0] - math.sin(heading) * step, centre[1] - math.cos(heading) * step * .7]
        keys = [(0, start, zoom + .55, 58, turn), (last, centre, zoom + .95, 66, turn + 16)]
    elif name == 'regional_zoom':
        wide = max(2.0, zoom - 3.2)
        dive = max(1, min(last - 1, round(frames * .55)))
        keys = [(0, centre, wide, 0, 0), (dive, centre, zoom + .35, 28, turn * .4), (last, centre, zoom + .55, 34, turn * .5)]
    elif name == 'slow_orbit':
        keys = [(0, centre, zoom + .3, 46, turn), (last, centre, zoom + .45, 50, turn + 34)]
    else:
        raise ValueError(f"Карта: camera_preset — {'/'.join(CAMERA_PRESETS)}")
    return [{'frame': int(frame), 'center': [round(max(-180, min(180, c[0])), 5), round(max(-85, min(85, c[1])), 5)],
             'zoom': round(max(1, min(12, z)), 3), 'pitch': max(0, min(MAX_PITCH, pitch)), 'bearing': bearing}
            for frame, c, z, pitch, bearing in keys]


def resolve_camera(p, frames, energy=None, seed=0):
    """A map without explicit camera keyframes gets a preset chosen by camera_preset, the scene role and the seed.

    Old plans with `camera` keep their keyframes untouched."""
    p = dict(p)
    if 'camera' in p and 'camera_preset' in p:
        raise ValueError('Карта: задай либо camera (ключевые кадры), либо camera_preset, не оба')
    if 'camera' in p:
        return p
    name = choose_camera_preset(p, energy, seed)
    if name not in CAMERA_PRESETS:
        raise ValueError(f"Карта: camera_preset — {'/'.join(CAMERA_PRESETS)}")
    p.update(camera_preset=name, camera=camera_preset(name, p, frames, seed))
    return p


def geographic_params(params, frames, energy=None, seed=0):
    p = params.get('geo')
    if not isinstance(p, dict) or frames < 60:
        raise ValueError('map_geographic: нужен params.geo и минимум 2 секунды')
    if p.get('mode', 'terrain') not in ('flat', 'terrain'):
        raise ValueError('Карта: mode flat/terrain')
    if 'focus' in p:
        coordinate(p['focus'])
    if p.get('skin') not in (None, *MAP_SKINS):
        raise ValueError(f"Карта: skin — {'/'.join(MAP_SKINS)} (по умолчанию тема выпуска)")
    p = resolve_camera(p, frames, energy, seed)
    for key in ('title', 'date'):
        if key in p: text(p[key], f'Карта.{key}', 100)
    cameras = p.get('camera')
    if not isinstance(cameras, list) or not 2 <= len(cameras) <= 12:
        raise ValueError('Карта: camera — 2–12 ключевых кадров')
    previous = -1
    for cam in cameras:
        if not isinstance(cam, dict): raise ValueError('Карта: camera — объекты')
        coordinate(cam.get('center'))
        onset = cam.get('frame')
        if type(onset) is not int or not previous < onset < frames:
            raise ValueError('Карта: camera.frame по порядку внутри сцены')
        previous = onset
        for key, lo, hi, default in [('zoom',1,12,6),('pitch',0,MAX_PITCH,0),('bearing',-360,360,0)]:
            value=cam.get(key,default)
            if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not lo <= value <= hi:
                raise ValueError(f'Карта: {key} от {lo} до {hi}')
    if cameras[0]['frame'] != 0: raise ValueError('Карта: первая camera.frame=0')
    features=[]
    highlights=p.get('highlights', [])
    if not isinstance(highlights,list) or len(highlights)>20: raise ValueError('Карта: до 20 highlights')
    lookup={f['properties']['code']:f for f in countries()}
    for row in highlights:
        if not isinstance(row,dict) or row.get('country') not in lookup:
            raise ValueError('Карта: highlights.country — код Natural Earth, например CHE/DEU/FRA')
        features.append(lookup[row['country']])
    if 'historical_year' in p:
        raise ValueError('Карта: исторический год не меняет современные границы; используй отдельную проверенную историческую карту, а geo.date — только подпись')
    for key, minimum in [('routes',2),('markers',1),('regions',3)]:
        rows=p.get(key,[])
        if not isinstance(rows,list) or len(rows)>20: raise ValueError(f'Карта: до 20 {key}')
        for row in rows:
            if not isinstance(row,dict): raise ValueError(f'Карта: {key} — объекты')
            pts=row.get('points') if key!='markers' else [row.get('position')]
            if not isinstance(pts,list) or not minimum<=len(pts)<=100: raise ValueError('Карта: неверное количество points')
            for xy in pts: coordinate(xy)
            text(row.get('label'), 'Карта.label', 80)
    for row in highlights+p.get('routes',[])+p.get('markers',[])+p.get('regions',[]):
        onset,draw=row.get('start_frame',0),row.get('draw_frames',24)
        if type(onset) is not int or type(draw) is not int or not 0 <= onset < onset+draw <= frames-10:
            raise ValueError('Карта: start_frame/draw_frames внутри сцены с временем для чтения')
        color=row.get('color','#e5c65f')
        if not isinstance(color,str) or len(color)!=7 or color[0]!='#' or any(c not in '0123456789abcdefABCDEF' for c in color[1:]):
            raise ValueError('Карта: color #RRGGBB')
    return {**p,'features':features,'countries':{'type':'FeatureCollection','features':countries()}}


def validate_geo_scene(scene):
    if is_geo_scene(scene):
        if scene.get('type')!='photo': raise ValueError('Географическая карта: type:photo')
        geographic_params(scene.get('params',{}),round(float(scene.get('end',scene.get('duration',5)))*30)-round(float(scene.get('start',0))*30))


def graphic_placeholder(scene, folder):
    """A picker thumbnail for a map or chart rendered from structured scene data."""
    from PIL import Image, ImageDraw
    import hashlib
    folder=Path(folder);folder.mkdir(parents=True,exist_ok=True)
    key=hashlib.sha256(json.dumps(scene.get('params',{}),sort_keys=True).encode()).hexdigest()[:12]
    path=folder/f'map_{key}.png'
    if not path.exists():
        image=Image.new('RGB',(1280,720),'#182324');d=ImageDraw.Draw(image)
        for x in range(0,1280,80):d.line((x,0,x,720),fill='#293938')
        for y in range(0,720,80):d.line((0,y,1280,y),fill='#293938')
        d.text((60,60),'DATA COMPARISON / REMOTION' if scene.get('template')=='data_comparison' else 'GEOGRAPHIC MAP / REMOTION',fill='#e5c65f')
        d.text((60,100),'This graphic is generated during video rendering.',fill='white')
        image.save(path)
    return str(path)
