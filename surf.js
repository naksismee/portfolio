"use strict";

const surfProjection = `
const float eyeHeight = 1.94;
const float focal = 1.62;
const float horizon = 0.245;

vec4 projectSurf(vec3 p, float aspect) {
  return vec4(p.x * focal / aspect, (p.y - eyeHeight) * focal + p.z * horizon,
              p.z * 1.004 - 1.002, p.z);
}
`;

const surfShape = `
uniform float u_time;
uniform vec4 u_pointer;

float wavePhase(vec2 p, float time) {
  return p.y * 0.96 + time * 1.28 - 4.53
       + p.x * 0.12 + 0.26 * sin(p.x * 0.61 - time * 0.34)
       + 0.19 * sin(p.x * 1.52 + p.y * 0.27)
       + 0.07 * sin(p.x * 3.17 - p.y * 0.72 + time * 0.48);
}

vec3 waveProfile(vec2 p, float time) {
  float phase = wavePhase(p, time);
  float bank = smoothstep(2.43, 3.95, p.y)
             * (1.0 - 0.79 * smoothstep(8.0, 27.0, p.y));
  float shoaling = smoothstep(3.05, 4.12, p.y) * (1.0 - smoothstep(5.35, 7.2, p.y));
  // The beach-facing side steepens first. The lip moves ahead of the base
  // as the swell enters shallow water, allowing the mesh to briefly fold.
  float profile = phase + 0.44 * shoaling * (cos(phase) - 1.0);
  float roll = 0.5 + 0.5 * cos(profile);
  float crest = roll * roll * roll * roll * roll;
  float chop = sin(p.y * 2.15 + p.x * 0.84 + time * 2.1) * 0.042
             + sin(p.y * 1.61 - p.x * 1.19 + time * 1.58) * 0.048
             + sin(p.y * 0.48 + p.x * 0.43 + time * 0.59) * 0.072;
  float shoulder = sin(p.x * 0.69 + p.y * 0.23 + time * 0.38);
  float amplitude = 1.12 + 0.16 * shoulder + 0.07 * sin(p.x * 1.88 - time * 0.63)
                          + 0.08 * sin(p.y * 0.42 + time * 0.54);
  float height = (crest * amplitude - 0.12) * bank
               + chop * smoothstep(2.4, 4.2, p.y);
  height += bank * crest * (0.016 * sin(p.x * 12.9 + p.y * 3.0 + time * 3.3)
                         + 0.009 * sin(p.x * 21.5 - p.y * 4.7 + time * 2.2));
  float lip = crest * crest * shoaling * (0.30 + 0.13 * shoulder);
  float surge = -sin(profile) * (0.18 + 0.71 * crest) * bank - lip;
  return vec3(height, surge, crest * bank);
}

vec3 surfShape(vec2 p) {
  vec3 wave = waveProfile(p, u_time);
  float radius = distance(p, u_pointer.xy);
  float age = u_time - u_pointer.z;
  if (age >= 0.0 && age < 1.15 && radius < 1.9) {
    wave.x += sin(19.0 * (radius - age * 1.12)) * exp(-2.9 * radius - 4.5 * age)
            * 0.027 * u_pointer.w;
  }
  return wave;
}
`;

const surfVertex = `
attribute vec2 a_grid;
uniform float u_aspect;
varying vec3 v_position;
varying vec3 v_normal;
varying vec2 v_floor;
varying float v_crest;
${surfProjection}
${surfShape}

void main() {
  // The still horizon carries the distant water. Spend the mesh on the
  // visible breakers so the reflected light can follow their curvature.
  float z = 1.43 * pow(38.0 / 1.43, pow(a_grid.y, 1.15));
  float x = a_grid.x * (z * u_aspect * 0.77 + 2.0);
  vec2 p = vec2(x, z);
  v_floor = p;
  vec3 flow = surfShape(p);
  vec3 xFlow = surfShape(p + vec2(0.065, 0.0));
  vec3 zFlow = surfShape(p + vec2(0.0, 0.065));
  vec3 dx = vec3(0.065, xFlow.x - flow.x, xFlow.y - flow.y);
  vec3 dz = vec3(0.0, zFlow.x - flow.x, 0.065 + zFlow.y - flow.y);
  v_position = vec3(x, flow.x, z + flow.y);
  v_normal = normalize(cross(dz, dx));
  v_crest = flow.z;
  gl_Position = projectSurf(v_position, u_aspect);
}
`;

const surfFragment = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_noise;
uniform sampler2D u_foam;
uniform sampler2D u_surface;
uniform float u_hasFoam;
uniform float u_hasSurface;
uniform float u_aspect;
uniform float u_time;
varying vec3 v_position;
varying vec3 v_normal;
varying vec2 v_floor;
varying float v_crest;

vec3 noise(vec2 q) {
  return texture2D(u_noise, q * 0.125).rgb;
}

void main() {
  vec2 floorPoint = v_floor;
  float x = floorPoint.x;
  float z = floorPoint.y;
  vec3 grains = noise(floorPoint * 1.28);
  float pulse = 0.5 + 0.5 * cos(u_time * 1.28 - 0.97 - x * 0.12);
  float runUp = pulse * pulse * pulse;
  float swash = 3.12 - 0.43 * runUp + 0.13 * sin(x * 0.99 - u_time * 0.47)
                    + 0.12 * (grains.g - 0.5);
  float shoreDistance = z - swash;
  if (shoreDistance < -0.045) discard;

  vec3 medium = noise(floorPoint * vec2(2.9, 5.1) + vec2(u_time * 0.07, u_time * 0.38));
  vec3 fine = noise(floorPoint * vec2(8.7, 19.2) + vec2(0.0, u_time * 0.91));
  float detail = 1.0 - smoothstep(10.0, 35.0, z);
  vec2 foamUv = floorPoint * vec2(0.29, 0.50)
              + vec2(medium.g * 0.07, medium.r * 0.14 + u_time * 0.28);
  float detailPhoto = dot(texture2D(u_foam, foamUv).rgb, vec3(0.24, 0.55, 0.21));
  float filaments = mix(medium.r, detailPhoto, u_hasFoam);
  vec3 fineRipples = vec3(medium.r - 0.5, 0.0, 0.63 * fine.g + 0.37 * medium.b - 0.5);
  vec3 n = normalize(v_normal + fineRipples * 0.20 * detail);
  vec3 view = normalize(vec3(0.0, 1.94, 0.0) - v_position);
  float facing = clamp(dot(n, view), 0.0, 1.0);
  float fresnel = 0.026 + 0.974 * pow(1.0 - facing, 4.25);
  float sunPath = min(0.34, u_aspect * 0.29);
  vec3 sun = normalize(vec3(sunPath, 0.102, 1.0));
  vec3 reflected = reflect(-view, n);
  float shine = max(dot(reflected, sun), 0.0);
  float sunOffset = (x / v_position.z - sunPath) * 5.2;
  float downSun = exp(-sunOffset * sunOffset);
  float reflectedHeight = sqrt(clamp(reflected.y, 0.0, 1.0));
  vec2 skyUv = vec2(0.5 + 0.42 * reflected.x, mix(0.431, 0.10, reflectedHeight));
  vec3 skyColor = texture2D(u_surface, skyUv).rgb;
  vec3 dimSky = mix(vec3(0.135, 0.218, 0.305), vec3(0.44, 0.304, 0.233), downSun * 0.55);
  vec3 reflection = mix(dimSky, skyColor, u_hasSurface * 0.62);
  float illuminated = clamp(0.54 + 0.40 * dot(n, sun), 0.18, 1.0);
  float face = smoothstep(0.02, 0.73, -n.z);
  float translucent = smoothstep(0.29, 1.10, v_position.y) * (0.46 + 0.54 * face);
  vec3 deep = mix(vec3(0.022, 0.088, 0.123), vec3(0.019, 0.058, 0.101), smoothstep(5.0, 24.0, z));
  vec3 glass = vec3(0.037, 0.293, 0.331) + vec3(0.085, 0.14, 0.107) * downSun;
  vec3 water = mix(deep, glass, translucent * 0.87) * (0.80 + 0.23 * illuminated);
  water = mix(water, reflection, fresnel * 0.74);
  float brokenGlint = mix(0.63, 1.0, smoothstep(0.31, 0.69, medium.b * 0.68 + fine.r * 0.32));
  water += vec3(1.0, 0.68, 0.41) * (0.19 * pow(shine, 28.0) + 0.31 * pow(shine, 122.0))
           * downSun * brokenGlint;
  water += vec3(0.04, 0.057, 0.066) * (filaments - 0.5) * detail;
  water *= 0.63 + 0.37 * smoothstep(-0.44, 0.19, n.y);

  // Foam clings to the pitching lip, then spreads as patchy whitewater.
  float breakZone = (1.0 - smoothstep(5.9, 11.6, z)) * smoothstep(2.9, 3.7, z);
  float foamPattern = smoothstep(0.24, 0.71, filaments + 0.09 * (fine.r - 0.5));
  float rim = smoothstep(0.67, 1.015, v_crest + (foamPattern - 0.33) * 0.26);
  float spilling = smoothstep(0.22, 0.86, v_crest) * face * foamPattern;
  float whiteWater = breakZone * (rim * (0.43 + 0.58 * foamPattern) + spilling * 0.56);
  float washSpread = (1.0 - smoothstep(0.10, 1.65 + runUp * 0.66, shoreDistance));
  float wash = washSpread * foamPattern * (0.40 + 0.38 * runUp);
  float foamEdge = 1.0 - smoothstep(0.035, 0.19 + grains.b * 0.15, abs(shoreDistance));
  float foam = min(1.0, whiteWater + wash + foamEdge * (0.49 + 0.40 * foamPattern));
  vec3 froth = mix(vec3(0.37, 0.54, 0.62), vec3(0.94, 0.92, 0.86), 0.29 + 0.60 * foamPattern);
  froth += vec3(0.11, 0.071, 0.035) * downSun * illuminated;
  water = mix(water, froth, foam);
  float alpha = (1.0 - smoothstep(12.0, 32.0, z))
              * smoothstep(-0.045, 0.18, shoreDistance)
              * (0.25 + 0.75 * max(smoothstep(0.0, 0.94, shoreDistance), foam));
  gl_FragColor = vec4(water, alpha);
}
`;

const sprayVertex = `
attribute vec3 a_seed;
uniform float u_aspect;
uniform float u_pixelScale;
varying float v_alpha;
${surfProjection}
${surfShape}
void main() {
  float x = a_seed.x * 2.0 - 1.0;
  x *= (u_aspect * 5.4 + 1.7);
  float breakAt = 4.42 + 1.13 * a_seed.y;
  float phase = wavePhase(vec2(x, breakAt), u_time) - a_seed.z * 0.39;
  float age = mod(phase + 50.26548, 6.28318) / 1.28;
  float lifespan = 0.33 + a_seed.y * 0.59;
  if (age > lifespan) {
    gl_Position = vec4(3.0, 3.0, 0.0, 1.0);
    gl_PointSize = 1.0;
    v_alpha = 0.0;
    return;
  }
  vec3 launch = waveProfile(vec2(x, breakAt), u_time - age);
  float y = launch.x + a_seed.z * 0.17 + age * (0.50 + a_seed.y * 1.07) - age * age * 1.48;
  vec3 p = vec3(x + age * (0.06 + 0.50 * a_seed.y), y,
                breakAt + launch.y - age * (0.81 + 0.91 * a_seed.z));
  float mist = smoothstep(0.76, 1.0, a_seed.z);
  v_alpha = smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.27, lifespan, age))
            * mix(1.0, 0.17, mist);
  gl_Position = projectSurf(p, u_aspect);
  gl_PointSize = max(1.0, (0.7 + 2.1 * a_seed.z + mist * (3.0 + age * 5.0)) * u_pixelScale);
}
`;

const sprayFragment = `
precision mediump float;
varying float v_alpha;
void main() {
  float shape = 1.0 - smoothstep(0.02, 0.47, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(0.94, 0.95, 0.90, v_alpha * shape * 0.57);
}
`;

const letteringVertex = `
attribute vec2 a_corner;
uniform vec4 u_rect;
uniform float u_depth;
varying vec2 v_uv;
void main() {
  v_uv = a_corner;
  vec2 xy = vec2(mix(u_rect.x, u_rect.z, a_corner.x), mix(u_rect.y, u_rect.w, a_corner.y));
  gl_Position = vec4(xy, u_depth, 1.0);
}
`;

const letteringFragment = `
precision mediump float;
uniform sampler2D u_letters;
varying vec2 v_uv;
void main() {
  vec4 paint = texture2D(u_letters, v_uv);
  if (paint.a < 0.003) discard;
  gl_FragColor = paint;
}
`;

function linkSurfProgram(gl, vertex, fragment, attributeName, uniformNames) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  const uniforms = Object.fromEntries(uniformNames.map((name) => [name, gl.getUniformLocation(program, name)]));
  return { program, attribute: gl.getAttribLocation(program, attributeName), uniforms };
}

function makeSurfGrid(gl) {
  const columns = 115;
  const rows = 90;
  const vertices = [];
  const indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      vertices.push(2 * col / columns - 1, row / rows);
      if (row === rows || col === columns) continue;
      const origin = row * (columns + 1) + col;
      const next = origin + columns + 1;
      indices.push(origin, next, origin + 1, origin + 1, next, next + 1);
    }
  }
  const points = gl.createBuffer();
  const faces = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  return { points, faces, count: indices.length };
}

function paintLettering(gl, texture, surface, heading, stage) {
  const line = heading.getBoundingClientRect();
  const padding = 20;
  const left = line.left - stage.left - padding;
  const top = line.top - stage.top - padding;
  const width = line.width + 2 * padding;
  const height = line.height + 2 * padding;
  const scale = Math.min(window.devicePixelRatio || 1, 1.6);
  surface.width = Math.ceil(width * scale);
  surface.height = Math.ceil(height * scale);

  const paint = surface.getContext("2d");
  paint.setTransform(scale, 0, 0, scale, 0, 0);
  paint.textBaseline = "alphabetic";
  for (const word of heading.children) {
    const style = getComputedStyle(word);
    const range = document.createRange();
    range.selectNodeContents(word);
    const bounds = range.getBoundingClientRect();
    paint.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    if ("letterSpacing" in paint) paint.letterSpacing = style.letterSpacing;
    const metrics = paint.measureText(word.textContent);
    const size = parseFloat(style.fontSize);
    const ascent = metrics.fontBoundingBoxAscent ?? size * 0.88;
    const descent = metrics.fontBoundingBoxDescent ?? size * 0.20;
    const baseline = padding + (line.height + ascent - descent) / 2;
    paint.fillStyle = style.color;
    paint.shadowColor = "#0616299f";
    paint.shadowBlur = 8 * scale;
    paint.shadowOffsetY = 2 * scale;
    paint.fillText(word.textContent, bounds.left - line.left + padding, baseline);
  }

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, surface);
  return [2 * left / stage.width - 1, 1 - 2 * top / stage.height,
          2 * (left + width) / stage.width - 1, 1 - 2 * (top + height) / stage.height];
}

function loadSurfTexture(gl, image, unit, tiled) {
  const result = { ready: false };
  const texture = gl.createTexture();
  function upload() {
    try {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      const wrap = tiled ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, tiled ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (tiled) gl.generateMipmap(gl.TEXTURE_2D);
      result.ready = true;
    } catch {
      // Some browsers block image textures loaded through local file URLs.
    }
  }
  if (image.complete && image.naturalWidth) {
    upload();
  } else {
    image.addEventListener("load", upload, { once: true });
  }
  return result;
}

function initSurf(ocean) {
  const canvas = ocean.querySelector(".surf-canvas");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) return null;

  const water = linkSurfProgram(gl, surfVertex, surfFragment, "a_grid",
    ["u_aspect", "u_time", "u_pointer", "u_noise", "u_foam", "u_surface", "u_hasFoam", "u_hasSurface"]);
  const spray = linkSurfProgram(gl, sprayVertex, sprayFragment, "a_seed",
    ["u_aspect", "u_time", "u_pixelScale"]);
  const words = linkSurfProgram(gl, letteringVertex, letteringFragment, "a_corner",
    ["u_rect", "u_depth", "u_letters"]);
  const grid = makeSurfGrid(gl);
  const particles = gl.createBuffer();
  const particleCount = 730;
  const randomSeeds = new Float32Array(particleCount * 3);
  let seed = 17341;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < randomSeeds.length; i++) randomSeeds[i] = random();
  gl.bindBuffer(gl.ARRAY_BUFFER, particles);
  gl.bufferData(gl.ARRAY_BUFFER, randomSeeds, gl.STATIC_DRAW);

  const noiseTexture = gl.createTexture();
  const noiseBytes = new Uint8Array(128 * 128 * 4);
  for (let index = 0; index < noiseBytes.length; index += 4) {
    noiseBytes[index] = random() * 256;
    noiseBytes[index + 1] = random() * 256;
    noiseBytes[index + 2] = random() * 256;
    noiseBytes[index + 3] = 255;
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 128, 128, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseBytes);
  gl.generateMipmap(gl.TEXTURE_2D);

  const foam = loadSurfTexture(gl, ocean.querySelector(".surf-texture"), gl.TEXTURE2, true);
  const surface = loadSurfTexture(gl, ocean.querySelector(".dusk-photo"), gl.TEXTURE3, false);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const typeTexture = gl.createTexture();
  const typeSurface = document.createElement("canvas");
  const heading = ocean.querySelector("h1");
  let ratio;
  let resolution;
  let letteringRect;
  let pointer = [0, 5, -10, 0];

  gl.clearColor(0, 0, 0, 0);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.disable(gl.CULL_FACE);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function resize() {
    const box = ocean.getBoundingClientRect();
    ratio = box.width / box.height;
    resolution = Math.min(1.35, 1280 / box.width, 820 / box.height,
      Math.sqrt(650000 / (box.width * box.height)));
    canvas.width = Math.max(1, Math.round(box.width * resolution));
    canvas.height = Math.max(1, Math.round(box.height * resolution));
    gl.viewport(0, 0, canvas.width, canvas.height);
    letteringRect = paintLettering(gl, typeTexture, typeSurface, heading, box);
  }

  function draw(time) {
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(water.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, grid.points);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grid.faces);
    gl.enableVertexAttribArray(water.attribute);
    gl.vertexAttribPointer(water.attribute, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(water.uniforms.u_aspect, ratio);
    gl.uniform1f(water.uniforms.u_time, time);
    gl.uniform4fv(water.uniforms.u_pointer, pointer);
    gl.uniform1i(water.uniforms.u_noise, 1);
    gl.uniform1i(water.uniforms.u_foam, foam.ready ? 2 : 1);
    gl.uniform1i(water.uniforms.u_surface, surface.ready ? 3 : 1);
    gl.uniform1f(water.uniforms.u_hasFoam, Number(foam.ready));
    gl.uniform1f(water.uniforms.u_hasSurface, Number(surface.ready));
    gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_SHORT, 0);

    gl.enable(gl.BLEND);
    gl.useProgram(words.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(words.attribute);
    gl.vertexAttribPointer(words.attribute, 2, gl.FLOAT, false, 0, 0);
    gl.uniform4fv(words.uniforms.u_rect, letteringRect);
    gl.uniform1f(words.uniforms.u_depth, 1.004 - 1.002 / 5.55);
    gl.uniform1i(words.uniforms.u_letters, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.depthMask(false);
    gl.useProgram(spray.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, particles);
    gl.enableVertexAttribArray(spray.attribute);
    gl.vertexAttribPointer(spray.attribute, 3, gl.FLOAT, false, 0, 0);
    gl.uniform1f(spray.uniforms.u_aspect, ratio);
    gl.uniform1f(spray.uniforms.u_time, time);
    gl.uniform1f(spray.uniforms.u_pixelScale, resolution);
    gl.drawArrays(gl.POINTS, 0, particleCount);
  }

  function ripple(clientX, clientY, time) {
    const box = ocean.getBoundingClientRect();
    const x = 2 * (clientX - box.left) / box.width - 1;
    const y = 1 - 2 * (clientY - box.top) / box.height;
    const depth = 1.94 * 1.62 / (0.245 - y);
    if (depth < 2.9 || depth > 23) return false;
    pointer = [x * ratio * depth / 1.62, depth, time, 1];
    return true;
  }

  resize();
  return { resize, draw, ripple };
}
