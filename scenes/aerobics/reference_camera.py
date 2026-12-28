"""Camera in Blender world units. Origin at the eye, +Y forward, +Z up at zero tilt."""
from math import atan, pi, radians
import bpy
from mathutils import Matrix, Vector


class ReferenceCamera:
    """Pixel coordinates are measured from the top left. Depth is optical-axis depth."""

    def __init__(self, width, height, focal_px, eye=(0, 0, 1.55), tilt_deg=0, yaw_deg=0):
        if min(width, height, focal_px) <= 0:
            raise ValueError("Positive image dimensions and focal length required")
        self.w, self.h, self.f = int(width), int(height), float(focal_px)
        self.eye = Vector(eye)
        self.rotation = (Matrix.Rotation(radians(yaw_deg), 3, 'Z') @
                         Matrix.Rotation(pi / 2 - radians(tilt_deg), 3, 'X'))

    @property
    def yfov(self):
        return 2 * atan(self.h / (2 * self.f))

    def ray(self, u, v):
        return self.rotation @ Vector(((u - self.w / 2) / self.f,
                                       (self.h / 2 - v) / self.f, -1))

    def point(self, u, v, depth):
        if depth <= 0:
            raise ValueError("Depth must be in front of the camera")
        return self.eye + depth * self.ray(u, v)

    def floor(self, u, v, z=0):
        ray = self.ray(u, v)
        if abs(ray.z) < 1e-6:
            raise ValueError("The viewing ray is parallel to the plane")
        depth = (z - self.eye.z) / ray.z
        if depth <= 0:
            raise ValueError("The ray intersects the plane behind the camera")
        return self.eye + ray * depth

    def project(self, point):
        x, y, z = self.rotation.transposed() @ (Vector(point) - self.eye)
        if z >= -1e-6:
            raise ValueError("The point is not in front of the camera")
        return self.w / 2 - self.f * x / z, self.h / 2 + self.f * y / z

    def create(self, scene=None, name="Reference", near=0.035, far=300):
        if not 0 < near < far:
            raise ValueError("Expected 0 < near < far")
        scene = scene or bpy.context.scene
        data = bpy.data.cameras.new(name)
        data.sensor_fit = 'VERTICAL'
        data.sensor_height = 24
        data.lens = self.f * data.sensor_height / self.h
        data.clip_start, data.clip_end = near, far
        camera = bpy.data.objects.new(name, data)
        scene.collection.objects.link(camera)
        camera.location = self.eye
        camera.rotation_euler = self.rotation.to_euler()
        scene.camera = camera
        render = scene.render
        render.resolution_x, render.resolution_y = self.w, self.h
        render.pixel_aspect_x = render.pixel_aspect_y = 1
        render.resolution_percentage = 100
        return camera
