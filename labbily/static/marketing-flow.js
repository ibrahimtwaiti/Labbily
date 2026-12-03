'use strict';

// Each seed follows one channel into a shared inbox. Both shaders are original to Labbily.
window.LabbilyFlow = (() => {
  const vertex = `
    attribute vec3 seed;
    uniform float time, density, direction;
    uniform vec2 pointer;
    varying float light;
    void main() {
      float t = fract(seed.x + time * (.065 + .025 * seed.z));
      float x = mix(-1.04, .82, t);
      float bend = sin(t * 5.2 + seed.y * 1.8 + time * .30);
      float y = mix(seed.y * .88, -.16, smoothstep(.0, .97, t));
      y += bend * sin(t * 3.14159) * .22;
      vec2 pos = vec2(x * direction, y);
      vec2 delta = pos - pointer;
      pos += delta * exp(-8.0 * dot(delta, delta)) * .32;
      gl_Position = vec4(pos, 0., 1.);
      gl_PointSize = (2.4 + 2.6 * seed.z) * density;
      light = smoothstep(0., .10, t) * (1. - smoothstep(.87, 1., t));
    }`;
  const fragment = `
    precision mediump float;
    varying float light;
    void main() {
      float r = length(gl_PointCoord - vec2(.5));
      float halo = 1. - smoothstep(.08, .5, r);
      vec3 ink = mix(vec3(.38, .57, 1.), vec3(.85, .96, .5), halo * halo);
      gl_FragColor = vec4(ink, light * halo * .90);
    }`;

  function create(canvas, count) {
    const gl = canvas.getContext('webgl', {
      alpha:true, antialias:false, depth:false, stencil:false, powerPreference:'low-power'
    });
    if (!gl) return null;
    const program = gl.createProgram();
    const buffer = gl.createBuffer();
    const shaders = [];
    function dispose() {
      if (!gl.isContextLost()) {
        gl.useProgram(null);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        shaders.forEach(shader => gl.deleteShader(shader));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    }
    try {
      if (!program || !buffer) throw Error('WebGL allocation failed');
      for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(kind);
        if (!shader) throw Error('WebGL shader unavailable');
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('WebGL link failed');
      const seeds = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        seeds[i*3] = (i * .618034) % 1;
        seeds[i*3+1] = (i % 7 - 3) / 3;
        seeds[i*3+2] = (i * .414214) % 1;
      }
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
      const attr = gl.getAttribLocation(program, 'seed');
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, 3, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const uniforms = {};
      for (const key of ['time','density','direction','pointer']) uniforms[key] = gl.getUniformLocation(program, key);
      return {
        resize(width, height, rtl) {
          const ratio = Math.min(devicePixelRatio || 1, 1.25, 1200 / width, 700 / height);
          canvas.width = Math.max(1, Math.round(width * ratio));
          canvas.height = Math.max(1, Math.round(height * ratio));
          gl.viewport(0, 0, canvas.width, canvas.height);
          gl.uniform1f(uniforms.density, ratio);
          gl.uniform1f(uniforms.direction, rtl ? -1 : 1);
        },
        draw(seconds, x, y) {
          gl.uniform1f(uniforms.time, seconds);
          gl.uniform2f(uniforms.pointer, x, y);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.drawArrays(gl.POINTS, 0, count);
        },
        dispose
      };
    } catch {
      dispose();
      return null;
    }
  }
  return Object.freeze({create});
})();
