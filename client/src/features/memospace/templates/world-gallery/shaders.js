import { AdditiveBlending, BackSide, Color, DoubleSide, ShaderMaterial } from 'three';

/** Deep violet space with soft clouds of blue light. */
export function createSkyMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDirection;
      float cloud(vec3 d, vec3 at, float size) {
        return smoothstep(size, 1.0, dot(d, normalize(at)));
      }
      void main() {
        vec3 d = normalize(vDirection);
        vec3 color = mix(vec3(0.115, 0.050, 0.420), vec3(0.200, 0.120, 0.660), smoothstep(-0.9, 0.5, d.y));
        vec3 blue = vec3(0.115, 0.215, 0.960);
        color = mix(color, blue, 0.85 * cloud(d, vec3(0.95, 0.10, -0.70), 0.62));
        color = mix(color, blue, 0.60 * cloud(d, vec3(-0.85, -0.45, -0.75), 0.72));
        color = mix(color, blue, 0.55 * cloud(d, vec3(-0.60, 0.50, 0.90), 0.60));
        color = mix(color, blue, 0.70 * cloud(d, vec3(0.70, -0.35, 0.95), 0.66));
        color = mix(color, vec3(0.330, 0.130, 0.800), 0.55 * cloud(d, vec3(-0.75, 0.40, -0.80), 0.70));
        color = mix(color, vec3(0.060, 0.030, 0.260), 0.70 * smoothstep(-0.25, -1.0, d.y));
        // Hides the steps between similar colours
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(color + grain / 160.0, 1.0);
      }`
  });
}

/** Falling water made of light. `time` moves it. */
export function createBeamMaterial({ color, columns, strength, isSoft = false }) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: {
      time: { value: 0 },
      color: { value: new Color(color) },
      columns: { value: columns },
      strength: { value: strength },
      softness: { value: isSoft ? 1 : 0 }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 at = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-at.xyz);
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `
      uniform float time, columns, strength, softness;
      uniform vec3 color;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
      float streaks(float lanes, float speed) {
        float lane = floor(vUv.x * lanes);
        float seed = hash(lane + lanes);
        float across = abs(fract(vUv.x * lanes) - 0.5) * 2.0;
        float flow = fract(vUv.y * (0.7 + seed) + time * speed * (0.6 + seed * 0.8) + seed * 7.0);
        return (1.0 - across * across) * smoothstep(0.0, 0.35, flow) * smoothstep(1.0, 0.45, flow) * (0.35 + 0.65 * seed);
      }
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        float glow = facing * facing * facing;
        float water = 0.3 + 1.5 * streaks(columns, 0.55) + 0.9 * streaks(columns * 2.0, 0.9);
        float alpha = mix(water, glow, softness) * strength;
        alpha *= smoothstep(0.0, 0.02, vUv.y) * mix(1.0, smoothstep(1.0, 0.7, vUv.y), softness);
        gl_FragColor = vec4(mix(color, vec3(1.0), (1.0 - softness) * smoothstep(0.7, 1.7, water) * 0.8) * alpha, 1.0);
        #include <colorspace_fragment>
      }`
  });
}

/** The basin the light falls into, with rings running outwards. */
export function createPoolMaterial() {
  return new ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float rings = 0.5 + 0.5 * sin(r * 26.0 - time * 3.2);
        vec3 color = mix(vec3(0.42, 0.92, 1.0), vec3(0.03, 0.42, 0.82), smoothstep(0.1, 1.0, r));
        color += rings * rings * 0.16 * (1.0 - r) + smoothstep(0.42, 0.0, r) * 0.5;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`
  });
}
