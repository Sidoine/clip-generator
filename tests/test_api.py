import os, tempfile
from fastapi.testclient import TestClient
from api.main import app

def test_project_round_trip_and_storyboard():
    with TestClient(app) as c:
        r=c.post('/api/projects',json={'title':'Test clip'}); assert r.status_code==200
        p=r.json(); assert p['duration'] is None
        r=c.patch(f"/api/projects/{p['id']}",json={'scenes':[{'start':0,'end':6,'title':'Opening'}]})
        assert r.status_code==200 and r.json()['scenes'][0]['title']=='Opening'
        assert c.get(f"/api/projects/{p['id']}").status_code==200

def test_missing_project_is_404():
    with TestClient(app) as c: assert c.get('/api/projects/not-a-project').status_code==404
