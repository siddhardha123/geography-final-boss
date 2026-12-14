"use strict";

const globePalettes = {
  light: {
    land: ["#cedca6", "#d8e4ab", "#d5dfa6", "#cbd9a1", "#dce5b2"],
    ocean: ["#b8e3db", "#91cbd0", "#5a97a7"],
    border: "#526a50a1",
    grid: "#2e6b6a3f",
    rim: "#c4efddc9",
    outline: "#2f5948",
  },
  dark: {
    land: ["#849b76", "#92a780", "#879e79", "#7e9674", "#9aac86"],
    ocean: ["#75a8a9", "#5a929c", "#346176"],
    border: "#263e31b0",
    grid: "#152f3959",
    rim: "#9ac8baaa",
    outline: "#18342c",
  },
};

const EARTH_RADIUS_KM = 6371;
const zoomLimits = { min: .5, max: 160 };
const zoomStep = Math.SQRT2;
const radians = Math.PI / 180;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function unitVector([longitude, latitude]) {
  const lon = longitude * radians;
  const lat = latitude * radians;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

function dot([x, y, z], [a, b, c]) {
  return x * a + y * b + z * c;
}

function renderPolygon(coordinates) {
  const geometry = { type: "Polygon", coordinates };
  const axis = unitVector(d3.geoCentroid(geometry));
  const cosine = coordinates[0].reduce((min, point) => Math.min(min, dot(axis, unitVector(point))), 1);
  // A cap smaller than a hemisphere also contains the great-circle edges between its vertices.
  if (!(cosine > 0)) return { geometry };
  return { geometry, axis, cosine, sine: Math.sqrt(1 - cosine ** 2) };
}

class Globe {
  constructor(canvas, shapes, scale) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.scaleBar = scale.firstElementChild;
    this.scaleLabel = scale.lastElementChild;
    this.shapes = shapes;
    this.shapeByCode = new Map(shapes.filter(({ code }) => code).map((shape) => [shape.code, shape]));
    this.layers = shapes.map(({ code, geometry }) => ({
      code,
      polygons: (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).map(renderPolygon),
    }));
    this.layerByCode = new Map(this.layers.filter(({ code }) => code).map((layer) => [layer.code, layer]));
    this.countryLabels = [...this.shapeByCode.values()]
      .map((place) => ({ place, area: d3.geoArea(place.geometry) }))
      .sort((first, second) => second.area - first.area);
    this.colors = new Map();
    this.pins = new Map();
    this.pointers = new Map();
    this.home = [-13, 23];
    this.view = [...this.home];
    this.zoom = 1;
    this.projection = d3.geoOrthographic().precision(0.65);
    this.path = d3.geoPath(this.projection, this.context);
    this.grid = d3.geoGraticule().step([20, 20])();
    this.motion = matchMedia("(prefers-reduced-motion: reduce)");

    new ResizeObserver(() => this.resize()).observe(canvas);
    new MutationObserver(() => this.scheduleDraw()).observe(document.documentElement, {
      attributeFilter: ["data-theme"],
    });
    canvas.addEventListener("pointerdown", (event) => this.startDrag(event));
    canvas.addEventListener("pointermove", (event) => this.moveDrag(event));
    canvas.addEventListener("pointerup", (event) => this.stopDrag(event));
    canvas.addEventListener("lostpointercapture", (event) => this.stopDrag(event));
    canvas.addEventListener("wheel", (event) => this.onWheel(event), { passive: false });
    canvas.addEventListener("dblclick", (event) => this.onDoubleClick(event));
    canvas.addEventListener("keydown", (event) => this.onKey(event));
    this.resize();
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    const density = Math.min(window.devicePixelRatio || 1, 2);
    this.width = width;
    this.height = height;
    this.center = [width / 2, height / 2];
    this.baseRadius = Math.min(width * .47, Math.max(height - 100, height * .6) * .49);
    this.canvas.width = Math.round(width * density);
    this.canvas.height = Math.round(height * density);
    this.context.setTransform(density, 0, 0, density, 0, 0);
    this.projection.translate(this.center).clipExtent([[-2, -2], [width + 2, height + 2]]);
    this.draw();
  }

  updateProjection() {
    this.radius = this.baseRadius * this.zoom;
    this.projection.scale(this.radius).rotate([-this.view[0], -this.view[1]]);
  }

  draw() {
    const ctx = this.context;
    const [x, y] = this.center;
    if (!x || !y) return;
    this.updateProjection();
    const palette = globePalettes[document.documentElement.dataset.theme] || globePalettes.light;
    const radius = this.radius;
    const rimVisible = radius < Math.hypot(x, y) + 2;
    this.canvas.parentElement.classList.toggle("has-zoomed-map", this.zoom > 1.18);
    const cameraAxis = unitVector(this.view);
    const viewSine = Math.min(1, Math.hypot(x + 2, y + 2) / radius);
    const viewCosine = Math.sqrt(1 - viewSine ** 2);
    const trace = ({ polygons }) => {
      let visible = false;
      for (const { geometry, axis, cosine, sine } of polygons) {
        if (axis && dot(axis, cameraAxis) < cosine * viewCosine - sine * viewSine - 1e-9) continue;
        this.path(geometry);
        visible = true;
      }
      return visible;
    };
    ctx.clearRect(0, 0, this.width, this.height);

    const ocean = ctx.createRadialGradient(x - radius * .32, y - radius * .39, 0, x, y, radius * 1.1);
    ocean.addColorStop(0, palette.ocean[0]);
    ocean.addColorStop(.64, palette.ocean[1]);
    ocean.addColorStop(1, palette.ocean[2]);
    ctx.save();
    ctx.fillStyle = ocean;
    if (rimVisible) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.shadowColor = "#0a211caa";
      ctx.shadowBlur = Math.min(radius * .16, 64);
      ctx.shadowOffsetY = Math.min(radius * .09, 36);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.clip();
    } else {
      ctx.fillRect(0, 0, this.width, this.height);
    }

    ctx.lineJoin = "round";
    this.layers.forEach((layer, index) => {
      const { code } = layer;
      const heat = this.colors.get(code);
      ctx.beginPath();
      if (!trace(layer)) return;
      ctx.fillStyle = heat || palette.land[index % palette.land.length];
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = .65;
      ctx.stroke();
    });

    ctx.beginPath();
    this.path(this.grid);
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = .65;
    ctx.stroke();

    const shade = ctx.createRadialGradient(x - radius * .3, y - radius * .38, radius * .07, x, y, radius);
    shade.addColorStop(0, "#ffffe82c");
    shade.addColorStop(.65, "#ffffe800");
    shade.addColorStop(1, "#173c4e39");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();

    if (rimVisible) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    if (this.inspected) {
      ctx.beginPath();
      trace(this.layerByCode.get(this.inspected.code));
      ctx.strokeStyle = palette.outline;
      ctx.lineWidth = 1.75;
      ctx.stroke();
    }

    if (this.showSmallTargets) this.drawSmallTargets();
    if (this.showCountryLabels) this.drawCountryLabels();

    for (const [place, { color, point }] of this.pins) {
      this.drawPin(point, color, place.city ? 5.25 : 4.25);
    }
    if (this.inspected?.city && !this.pins.has(this.inspected)) {
      this.drawPin(this.inspected.point, "#fff9df", 5.25);
    }
    if (this.pendingPin) this.drawPin(this.pendingPin, "#ffb75f", 7);

    if (this.marker && this.isVisible(this.marker.point)) this.drawMarker();
    this.drawScale();
  }

  drawScale() {
    const maximum = EARTH_RADIUS_KM * Math.asin(Math.min(78 / this.radius, .8));
    const magnitude = 10 ** Math.floor(Math.log10(maximum));
    const rounded = (maximum >= 5 * magnitude ? 5 : maximum >= 2 * magnitude ? 2 : 1) * magnitude;
    const label = rounded < 1 ? `${Math.round(rounded * 1000)} m` : `${rounded} km`;
    const width = `${Math.round(this.radius * Math.sin(rounded / EARTH_RADIUS_KM))}px`;
    if (this.scaleLabel.textContent !== label) this.scaleLabel.textContent = label;
    if (this.scaleBar.style.width !== width) this.scaleBar.style.width = width;
  }

  isVisible(point) {
    return d3.geoDistance(this.view, point) < Math.PI / 2 - .025;
  }

  drawSmallTargets() {
    this.smallTargets = [];
    for (const { place, area } of this.countryLabels) {
      if (area * this.radius ** 2 > 40 || !this.isVisible(place.point)) continue;
      const [x, y] = this.projection(place.point);
      if (x < 0 || x > this.width || y < 0 || y > this.height) continue;
      this.drawPin(place.point, "#fff6df", 2.8);
      this.smallTargets.push({ place, x, y });
    }
  }

  drawCountryLabels() {
    const ctx = this.context;
    const fontSize = this.width < 500 ? 11 : 12;
    ctx.font = `700 ${fontSize}px "DM Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#f3f4dc";
    ctx.fillStyle = "#152d24";
    ctx.lineWidth = 2.5;
    this.labelTargets = [];

    const labels = this.inspected
      ? [{ place: this.inspected }, ...this.countryLabels.filter(({ place }) => place.code !== this.inspected.code)]
      : this.countryLabels;
    for (const { place } of labels) {
      if (!this.isVisible(place.point)) continue;
      const [x, pointY] = this.projection(place.point);
      const y = pointY - 6;
      const halfWidth = ctx.measureText(place.name).width / 2 + 4;
      const box = { place, left: x - halfWidth, right: x + halfWidth, top: y - 8, bottom: y + 8 };
      if (box.left < 4 || box.right > this.width - 4 || box.top < 4 || box.bottom > this.height - 4) continue;
      if (this.labelTargets.some((label) =>
        box.left < label.right && box.right > label.left && box.top < label.bottom && box.bottom > label.top)) continue;
      ctx.strokeText(place.name, x, y);
      ctx.fillText(place.name, x, y);
      this.labelTargets.push(box);
    }
    ctx.textAlign = "start";
  }

  drawPin(point, color, radius) {
    if (!this.isVisible(point)) return;
    const ctx = this.context;
    const [x, y] = this.projection(point);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#223f35";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  drawMarker() {
    const ctx = this.context;
    const { point, name, color } = this.marker;
    const [x, y] = this.projection(point);
    if (x < 12 || x > this.width - 12 || y < 0 || y > this.height) return;
    const height = 29;
    ctx.font = '700 13px "DM Sans", sans-serif';
    const width = Math.min(ctx.measureText(name).width + 34, this.width - 16);
    const left = Math.max(8, Math.min(this.width - width - 8, x - width / 2));
    const above = y > height + 17;
    const top = above ? y - height - 12 : y + 12;

    ctx.beginPath();
    ctx.moveTo(x, above ? top + height : top);
    ctx.lineTo(x, y);
    ctx.strokeStyle = "#243b32";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(left, top, width, height, 7);
    ctx.shadowColor = "#0b282685";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "#fdfdf1";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#234338";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(left + 12, top + height / 2, 4.1, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#233b3750";
    ctx.stroke();
    ctx.fillStyle = "#243b32";
    ctx.textBaseline = "middle";
    ctx.fillText(name, left + 22, top + height / 2 + .5, width - 30);
  }

  mark(place, color, point = place.point) {
    if (!place.city) this.colors.set(place.code, color);
    this.pins.set(place, { color, point });
    this.focus({ point, name: place.name }, color);
  }

  focus({ point, name }, color) {
    this.marker = { point, name, color };
    this.flyTo(point);
  }

  flyTo(point) {
    this.stopCamera();
    const path = d3.geoInterpolate(this.view, point);
    const duration = this.motion.matches ? 0 : Math.min(900, 360 + 160 * path.distance);
    if (!duration || path.distance < .01) {
      this.view = [...point];
      this.draw();
      return;
    }
    const start = performance.now();
    const step = (time) => {
      const progress = Math.min(1, (time - start) / duration);
      this.view = path(1 - (1 - progress) ** 3);
      this.draw();
      if (progress < 1) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  reset() {
    this.stopCamera();
    this.view = [...this.home];
    this.zoom = 1;
    this.draw();
  }

  clear() {
    this.marker = null;
    this.pendingPin = null;
    this.colors.clear();
    this.pins.clear();
    this.inspected = null;
    this.reset();
  }

  inspect(place) {
    this.inspected = place;
    this.scheduleDraw();
  }

  aimAt(point) {
    this.pendingPin = point;
    this.scheduleDraw();
  }

  startDrag(event) {
    if (event.button !== 0 || this.pointers.size >= 2) return;
    this.stopCamera();
    this.canvas.setPointerCapture(event.pointerId);
    this.gesture = this.pointers.size > 0;
    this.pointers.set(event.pointerId, this.coordinates(event));
    this.lastDrag = { time: event.timeStamp };
  }

  moveDrag(event) {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    const next = this.coordinates(event);
    if (!this.gesture && Math.hypot(next[0] - previous[0], next[1] - previous[1]) < 5) return;
    this.gesture = true;
    this.canvas.classList.add("is-dragging");
    this.pointers.set(event.pointerId, next);
    if (this.pointers.size === 2) {
      const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      const from = [(previous[0] + other[0]) / 2, (previous[1] + other[1]) / 2];
      const to = [(next[0] + other[0]) / 2, (next[1] + other[1]) / 2];
      const before = Math.hypot(previous[0] - other[0], previous[1] - other[1]);
      const after = Math.hypot(next[0] - other[0], next[1] - other[1]);
      this.moveCamera(this.zoom * (Math.max(12, after) / Math.max(12, before)), this.pointAt(from), to);
    } else {
      this.pan(previous, next);
      const elapsed = Math.max(8, event.timeStamp - this.lastDrag.time);
      this.lastDrag = { time: event.timeStamp, velocity: [(next[0] - previous[0]) / elapsed, (next[1] - previous[1]) / elapsed] };
    }
  }

  stopDrag(event) {
    if (!this.pointers.delete(event.pointerId)) return;
    if (this.pointers.size) {
      this.lastDrag = { time: event.timeStamp };
      return;
    }
    this.canvas.classList.remove("is-dragging");
    if (event.type !== "pointerup") return;
    if (!this.gesture) this.pick(event);
    else if (this.lastDrag.velocity && event.timeStamp - this.lastDrag.time < 60 && !this.motion.matches) {
      this.glide(this.lastDrag.velocity);
    }
  }

  pan(from, to) {
    if (this.isOnGlobe(from) && this.isOnGlobe(to)) {
      this.moveCamera(this.zoom, this.pointAt(from), to);
    } else {
      const degreesPerPixel = 77 / this.radius;
      this.rotate((from[0] - to[0]) * degreesPerPixel, (to[1] - from[1]) * degreesPerPixel);
    }
  }

  glide(velocity) {
    const speed = Math.hypot(...velocity);
    if (speed < .3) return;
    const [vx, vy] = velocity.map((value) => value / Math.max(1, speed / 1.4));
    const [x, y] = this.center;
    const start = performance.now();
    let last = 0;
    const step = (time) => {
      const elapsed = Math.max(0, time - start);
      const distance = 95 * (1 - Math.exp(-elapsed / 95));
      this.pan(this.center, [x + vx * (distance - last), y + vy * (distance - last)]);
      last = distance;
      if (elapsed < 320) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  coordinates(event) {
    const bounds = this.canvas.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top];
  }

  isOnGlobe([x, y]) {
    return Math.hypot(x - this.center[0], y - this.center[1]) <= this.radius;
  }

  pointAt(pixel) {
    return this.isOnGlobe(pixel) ? this.projection.invert(pixel) : this.view;
  }

  pick(event) {
    this.pickAt(this.coordinates(event), event.pointerType === "touch" ? 8 : 5);
  }

  pickAt(coordinates, hitRadius) {
    if (!this.onPick) return;
    if (!this.isOnGlobe(coordinates)) {
      this.onPick();
      return;
    }
    const [x, y] = coordinates;
    if (this.showCountryLabels) {
      const label = this.labelTargets?.find(({ left, right, top, bottom }) =>
        x >= left && x <= right && y >= top && y <= bottom);
      if (label) {
        this.onPick(label.place.code, label.place.point);
        return;
      }
    }
    if (this.showSmallTargets) {
      let closest = hitRadius;
      let smallCountry;
      for (const target of this.smallTargets || []) {
        const distance = Math.hypot(target.x - x, target.y - y);
        if (distance >= closest) continue;
        closest = distance;
        smallCountry = target.place;
      }
      if (smallCountry) {
        this.onPick(smallCountry.code, smallCountry.point);
        return;
      }
    }
    const point = this.projection.invert(coordinates);
    const nearestPin = this.keyboardPin ? undefined : this.findPin(x, y);
    const shape = this.shapes.find(({ geometry }) => d3.geoContains(geometry, point));
    this.onPick(nearestPin?.code || shape?.code, point, nearestPin);
  }

  findPin(x, y) {
    const pins = [...this.pins].reverse();
    if (this.inspected?.city && !this.pins.has(this.inspected)) {
      pins.unshift([this.inspected, { point: this.inspected.point }]);
    }
    return pins.find(([, { point }]) => {
      if (!this.isVisible(point)) return false;
      const [pinX, pinY] = this.projection(point);
      return Math.hypot(pinX - x, pinY - y) < 9;
    })?.[0];
  }

  rotate(longitude, latitude) {
    const [lon, lat] = this.view;
    this.view = [
      ((lon + longitude + 180) % 360 + 360) % 360 - 180,
      clamp(lat + latitude, -89.9, 89.9),
    ];
    this.updateProjection();
    this.scheduleDraw();
  }

  scheduleDraw() {
    if (this.pendingDraw) return;
    this.pendingDraw = requestAnimationFrame(() => {
      this.pendingDraw = 0;
      this.draw();
    });
  }

  moveCamera(zoom, point, pixel) {
    this.zoom = clamp(zoom, zoomLimits.min, zoomLimits.max);
    const radius = this.baseRadius * this.zoom;
    const dx = (pixel[0] - this.center[0]) / radius;
    const dy = (this.center[1] - pixel[1]) / radius;
    const shrink = Math.max(1, Math.hypot(dx, dy) / .995);
    const latitude = point[1] * radians;
    const east = clamp(dx / shrink, -Math.cos(latitude), Math.cos(latitude));
    const up = dy / shrink;
    const front = Math.sqrt(Math.max(0, 1 - east ** 2 - up ** 2));

    // Solve for the north-up camera center that puts the geographic anchor at the desired pixel.
    const acrossPole = Math.cos((point[0] - this.view[0]) * radians) < 0;
    let meridian = (acrossPole ? -1 : 1) * Math.sqrt(Math.max(0, Math.cos(latitude) ** 2 - east ** 2));
    const cameraLatitude = (horizontal) =>
      ((Math.atan2(Math.sin(latitude), horizontal) - Math.atan2(up, front)) / radians + 540) % 360 - 180;
    let north = cameraLatitude(meridian);
    const alternate = cameraLatitude(-meridian);
    if (Math.abs(north) > 90 && Math.abs(alternate) < Math.abs(north)) {
      north = alternate;
      meridian = -meridian;
    }
    const bearing = Math.atan2(east, meridian);
    this.view = [((point[0] - bearing / radians + 540) % 360) - 180, clamp(north, -89.9, 89.9)];
    this.updateProjection();
    this.scheduleDraw();
  }

  stopCamera() {
    cancelAnimationFrame(this.animation);
    cancelAnimationFrame(this.zoomFrame);
    this.zoomFrame = 0;
    this.zoomMotion = undefined;
  }

  zoomBy(factor, pixel = this.center) {
    const goal = clamp((this.zoomMotion?.goal ?? this.zoom) * factor, zoomLimits.min, zoomLimits.max);
    if (!this.zoomMotion && goal === this.zoom) return;
    cancelAnimationFrame(this.animation);
    if (!this.isOnGlobe(pixel)) pixel = this.center;
    const current = this.zoomMotion;
    const sameAnchor = current && current.pixel[0] === pixel[0] && current.pixel[1] === pixel[1];
    const point = sameAnchor ? current.point : this.pointAt(pixel);
    if (this.motion.matches) {
      this.stopCamera();
      this.moveCamera(goal, point, pixel);
      return;
    }
    this.zoomMotion = { goal, point, pixel };
    if (this.zoomFrame) return;
    let previous = performance.now();
    const step = (time) => {
      const motion = this.zoomMotion;
      const remaining = Math.log(motion.goal / this.zoom);
      const settled = Math.abs(remaining) < .003;
      const progress = 1 - Math.exp(-Math.max(8, time - previous) / 45);
      previous = time;
      this.moveCamera(settled ? motion.goal : this.zoom * Math.exp(remaining * progress), motion.point, motion.pixel);
      if (settled) {
        this.zoomFrame = 0;
        this.zoomMotion = undefined;
      } else {
        this.zoomFrame = requestAnimationFrame(step);
      }
    };
    this.zoomFrame = requestAnimationFrame(step);
  }

  onWheel(event) {
    const pixel = this.coordinates(event);
    if (!this.isOnGlobe(pixel)) return;
    event.preventDefault();
    const unit = event.deltaMode;
    const delta = event.deltaY * (unit === 1 ? 16 : unit === 2 ? this.height : 1);
    const speed = event.ctrlKey ? .009 : .0028;
    this.zoomBy(Math.exp(clamp(-delta * speed, -.8, .8)), pixel);
  }

  onDoubleClick(event) {
    const pixel = this.coordinates(event);
    if (!this.isOnGlobe(pixel)) return;
    event.preventDefault();
    this.zoomBy(event.shiftKey ? .5 : 2, pixel);
  }

  apply(action) {
    if (action === "reset") {
      this.reset();
      return;
    }
    this.zoomBy(action === "in" ? zoomStep : 1 / zoomStep);
  }

  onKey(event) {
    const rotations = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] };
    const actions = { "+": "in", "=": "in", "-": "out", Home: "reset" };
    if (Object.hasOwn(rotations, event.key)) {
      event.preventDefault();
      this.stopCamera();
      const scale = (event.shiftKey ? .04 : 1) / this.zoom;
      this.rotate(...rotations[event.key].map((degrees) => degrees * scale));
    } else if (Object.hasOwn(actions, event.key)) {
      event.preventDefault();
      this.apply(actions[event.key]);
    } else if (this.keyboardPin && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      this.stopCamera();
      this.pickAt(this.center, 5);
    }
  }
}
