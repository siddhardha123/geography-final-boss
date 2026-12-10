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

class Globe {
  constructor(canvas, shapes) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.shapes = shapes;
    this.shapeByCode = new Map(shapes.filter(({ code }) => code).map((shape) => [shape.code, shape]));
    this.colors = new Map();
    this.pins = new Map();
    this.pointers = new Map();
    this.home = [-13, 23];
    this.view = [...this.home];
    this.zoom = 1;
    this.projection = d3.geoOrthographic().precision(0.65);
    this.path = d3.geoPath(this.projection, this.context);
    this.grid = d3.geoGraticule().step([20, 20])();
    this.sphere = { type: "Sphere" };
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
    canvas.addEventListener("keydown", (event) => this.onKey(event));
    this.resize();
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    const density = Math.min(window.devicePixelRatio || 1, 2);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * density);
    this.canvas.height = Math.round(height * density);
    this.context.setTransform(density, 0, 0, density, 0, 0);
    this.draw();
  }

  draw() {
    const ctx = this.context;
    const x = this.width / 2;
    const y = this.height / 2;
    if (!x || !y) return;
    const palette = globePalettes[document.documentElement.dataset.theme] || globePalettes.light;
    const radius = Math.min(x * .94, y * .98) * this.zoom;
    this.radius = radius;
    this.projection.translate([x, y]).scale(radius).rotate([-this.view[0], -this.view[1]]);
    ctx.clearRect(0, 0, this.width, this.height);

    const ocean = ctx.createRadialGradient(x - radius * .32, y - radius * .39, 0, x, y, radius * 1.1);
    ocean.addColorStop(0, palette.ocean[0]);
    ocean.addColorStop(.64, palette.ocean[1]);
    ocean.addColorStop(1, palette.ocean[2]);
    ctx.beginPath();
    this.path(this.sphere);
    ctx.fillStyle = ocean;
    ctx.shadowColor = "#0a211caa";
    ctx.shadowBlur = radius * .16;
    ctx.shadowOffsetY = radius * .09;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.lineJoin = "round";
    ctx.save();
    ctx.clip();
    this.shapes.forEach(({ code, geometry }, index) => {
      const heat = this.colors.get(code);
      ctx.beginPath();
      this.path(geometry);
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
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();

    ctx.beginPath();
    this.path(this.sphere);
    ctx.strokeStyle = palette.rim;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (this.inspected) {
      ctx.beginPath();
      this.path(this.shapeByCode.get(this.inspected.code).geometry);
      ctx.strokeStyle = palette.outline;
      ctx.lineWidth = 1.75;
      ctx.stroke();
    }

    for (const [place, color] of this.pins) {
      this.drawPin(place, color);
    }
    if (this.inspected?.city && !this.pins.has(this.inspected)) {
      this.drawPin(this.inspected, "#fff9df");
    }

    if (this.marker && this.isVisible(this.marker.point)) this.drawMarker();
  }

  isVisible(point) {
    return d3.geoDistance(this.view, point) < Math.PI / 2 - .025;
  }

  drawPin(place, color) {
    if (!this.isVisible(place.point)) return;
    const ctx = this.context;
    const [x, y] = this.projection(place.point);
    ctx.beginPath();
    ctx.arc(x, y, place.city ? 5.25 : 4.25, 0, Math.PI * 2);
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

  mark(place, color) {
    if (!place.city) this.colors.set(place.code, color);
    this.pins.set(place, color);
    this.focus(place, color);
  }

  focus({ point, name }, color) {
    this.marker = { point, name, color };
    this.flyTo(point);
  }

  flyTo(point) {
    cancelAnimationFrame(this.animation);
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
    cancelAnimationFrame(this.animation);
    this.view = [...this.home];
    this.zoom = 1;
    this.draw();
  }

  clear() {
    this.marker = null;
    this.colors.clear();
    this.pins.clear();
    this.inspected = null;
    this.reset();
  }

  inspect(place) {
    this.inspected = place;
    this.scheduleDraw();
  }

  startDrag(event) {
    if (event.button !== 0 || this.pointers.size >= 2) return;
    cancelAnimationFrame(this.animation);
    this.canvas.setPointerCapture(event.pointerId);
    if (!this.pointers.size) this.gesture = false;
    this.pointers.set(event.pointerId, [event.clientX, event.clientY]);
    if (this.pointers.size === 2) this.gesture = true;
  }

  moveDrag(event) {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    const next = [event.clientX, event.clientY];
    const distance = ([x, y], [otherX, otherY]) => Math.hypot(x - otherX, y - otherY);
    if (!this.gesture && distance(previous, next) < 5) return;
    this.gesture = true;
    this.canvas.classList.add("is-dragging");
    this.pointers.set(event.pointerId, next);
    if (this.pointers.size === 2) {
      const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      this.zoomBy(distance(next, other) / Math.max(1, distance(previous, other)));
      return;
    }
    const degreesPerPixel = 77 / (this.radius || 100);
    this.rotate((previous[0] - next[0]) * degreesPerPixel, (next[1] - previous[1]) * degreesPerPixel);
  }

  stopDrag(event) {
    if (!this.pointers.delete(event.pointerId) || this.pointers.size) return;
    this.canvas.classList.remove("is-dragging");
    if (!this.gesture && event.type === "pointerup") this.pick(event);
  }

  coordinates(event) {
    const bounds = this.canvas.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top];
  }

  isOnGlobe([x, y]) {
    return Math.hypot(x - this.width / 2, y - this.height / 2) <= this.radius;
  }

  pick(event) {
    if (!this.onPick) return;
    const coordinates = this.coordinates(event);
    if (!this.isOnGlobe(coordinates)) {
      this.onPick();
      return;
    }
    const [x, y] = coordinates;
    const pins = [...this.pins.keys()].reverse();
    if (this.inspected?.city && !this.pins.has(this.inspected)) pins.unshift(this.inspected);
    const nearestPin = pins.find((place) => {
      if (!this.isVisible(place.point)) return false;
      const [pinX, pinY] = this.projection(place.point);
      return Math.hypot(pinX - x, pinY - y) < 9;
    });
    const point = this.projection.invert(coordinates);
    const shape = this.shapes.find(({ geometry }) => d3.geoContains(geometry, point));
    this.onPick(nearestPin?.code || shape?.code, point, nearestPin);
  }

  rotate(longitude, latitude) {
    const [lon, lat] = this.view;
    this.view = [
      ((lon + longitude + 180) % 360 + 360) % 360 - 180,
      Math.max(-89, Math.min(89, lat + latitude)),
    ];
    this.scheduleDraw();
  }

  scheduleDraw() {
    if (this.pendingDraw) return;
    this.pendingDraw = requestAnimationFrame(() => {
      this.pendingDraw = 0;
      this.draw();
    });
  }

  zoomBy(factor) {
    const next = Math.max(.72, Math.min(4, this.zoom * factor));
    if (next === this.zoom) return false;
    this.zoom = next;
    this.scheduleDraw();
    return true;
  }

  onWheel(event) {
    if (!this.isOnGlobe(this.coordinates(event))) return;
    const delta = event.deltaY * (event.deltaMode ? 15 : 1);
    if (this.zoomBy(Math.exp(-delta * .0018))) {
      event.preventDefault();
      cancelAnimationFrame(this.animation);
    }
  }

  apply(action) {
    if (action === "reset") {
      this.reset();
      return;
    }
    cancelAnimationFrame(this.animation);
    this.zoomBy(action === "in" ? 1.2 : 1 / 1.2);
  }

  onKey(event) {
    const rotations = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] };
    const actions = { "+": "in", "=": "in", "-": "out", Home: "reset" };
    if (Object.hasOwn(rotations, event.key)) {
      event.preventDefault();
      cancelAnimationFrame(this.animation);
      this.rotate(...rotations[event.key]);
    } else if (Object.hasOwn(actions, event.key)) {
      event.preventDefault();
      this.apply(actions[event.key]);
    }
  }
}
