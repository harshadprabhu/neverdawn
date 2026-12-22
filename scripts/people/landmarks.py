"""
Face landmarks for portrait.py: python landmarks.py <picture> <front view of the head from person.py> <out.json>
Needs `pip install mediapipe pillow numpy` and FACE_MODEL = Google's face_landmarker.task (Apache-2.0).
"""
import json
import os
import sys
import mediapipe as mp
import numpy as np
from PIL import Image


def find(path):
    im = Image.open(path).convert('RGB')
    # (a face that fills the picture is not found: give it some room)
    w, h = im.size
    room = Image.new('RGB', (w * 2, h * 2), (110, 110, 110))
    room.paste(im, (w // 2, h // 2))
    o = mp.tasks.vision.FaceLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_path=os.environ['FACE_MODEL']), num_faces=1, min_face_detection_confidence=0.2)
    with mp.tasks.vision.FaceLandmarker.create_from_options(o) as f:
        r = f.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.asarray(room).copy()))
    return np.array([[q.x * 2 - 0.5, q.y * 2 - 0.5] for q in r.face_landmarks[0]])


face, head = find(sys.argv[1]), find(sys.argv[2])
v = json.load(open(sys.argv[2] + '.json'))
at = np.stack([(head[:, 0] - 0.5) * v['size'] * v['px'] + v['mid'][0], v['mid'][1] - (head[:, 1] - 0.5) * v['size'] * v['px']], 1)
json.dump({'face': np.round(face, 5).tolist(), 'head': np.round(at, 5).tolist()}, open(sys.argv[3], 'w'))
print(len(face), 'points')
