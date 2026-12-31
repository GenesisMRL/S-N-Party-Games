import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { HUB_ISLANDS } from './hub-island';

export function coastalWater(night: boolean) {
  const geometry = new PlaneGeometry(190, 160);
  geometry.rotateX(-Math.PI / 2);
  const shoreline = HUB_ISLANDS
    .map(({ radius, height }, i) => `shoreElevation(p - shoals[${i}], ${radius.toFixed(1)}, ${height.toFixed(1)})`)
    .reduce((a, b) => `max(${a}, ${b})`);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      time: { value: 0 },
      shoals: { value: HUB_ISLANDS.map(({ x, z }) => new Vector2(x, z)) },
      deepColor: { value: new Color(night ? '#182945' : '#464668') },
      shallowColor: { value: new Color(night ? '#31777e' : '#57a5a2') },
      foamColor: { value: new Color(night ? '#98b9d1' : '#ffdbbf') },
      glintColor: { value: new Color(night ? '#a4bfff' : '#ffad6e') },
      hazeColor: { value: new Color(night ? '#475780' : '#d7918d') },
      lightX: { value: night ? -7 : 12 },
    },
    vertexShader: `
      varying vec3 waterPoint;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        waterPoint = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float time, lightX;
      uniform vec2 shoals[3];
      uniform vec3 deepColor, shallowColor, foamColor, glintColor, hazeColor;
      varying vec3 waterPoint;

      float shoreElevation(vec2 p, float radius, float height) {
        vec2 uv = p / radius;
        float a = atan(uv.y, uv.x);
        float coast = .78 + .09 * cos(a * 3.0) + .05 * sin(a * 7.0);
        float inland = max(0.0, 1.0 - length(uv) / coast);
        float ridge = .8 + .28 * cos(9.0 * uv.x + 2.0 * uv.y) * sin(7.0 * uv.y - uv.x)
          + .08 * cos(24.0 * uv.x - 31.0 * uv.y);
        return height * pow(inland, 1.55) * ridge - .32;
      }

      void main() {
        vec2 p = waterPoint.xz;
        vec2 v = normalize(cameraPosition - waterPoint).xz;
        float distanceToEye = length(cameraPosition - waterPoint);
        // The near-shore profile matches the terrain, with a wider offshore color gradient.
        float shore = ${shoreline};
        float shoal = max(1.0 - smoothstep(7.0, 14.0, length(p - shoals[0])),
          max(1.0 - smoothstep(10.0, 19.0, length(p - shoals[1])),
              1.0 - smoothstep(11.0, 20.0, length(p - shoals[2]))));
        float swell = sin(dot(p, vec2(.65, 1.21)) - time * 1.55);
        float crossSwell = sin(dot(p, vec2(-1.48, .55)) + time * 1.26);
        float ripple = sin(dot(p, vec2(3.2, 4.7)) - time * 2.05 + swell + crossSwell);
        float detail = 1.0 - smoothstep(30.0, 85.0, distanceToEye);
        float lagoon = clamp(shoal * (.47 + .53 * smoothstep(-.32, .03, shore)), 0.0, 1.0);
        vec3 color = mix(deepColor, shallowColor, lagoon);
        color *= 1.0 + .075 * swell + .047 * crossSwell + .027 * ripple * detail;
        float caustic = pow(1.0 - abs(sin(dot(p, vec2(2.6, -2.0)) + .66 * crossSwell + time * .65)
          * cos(dot(p, vec2(1.85, 3.18)) + swell)), 6.0);
        color += shallowColor * caustic * lagoon * detail * .20;
        float wash = (shore + .075 + .036 * swell + .022 * crossSwell);
        float foam = (1.0 - smoothstep(.013, .055, abs(wash + .02 * ripple * detail)))
          * smoothstep(-.57, .81, .62 * crossSwell + .38 * ripple) * lagoon;
        color = mix(color, foamColor, foam * .68);
        float sheen = pow(max(0.0, dot(v, normalize(p - vec2(lightX, -85.0)))), 33.0);
        float sparkle = pow(max(0.0, .51 * swell + .31 * crossSwell + .18 * ripple), 8.0);
        color += glintColor * sheen * (.13 + sparkle * detail * .53);
        color = mix(color, hazeColor, smoothstep(35.0, 125.0, distanceToEye) * .85);
        gl_FragColor = vec4(color, 1.0 - smoothstep(86.0, 130.0, distanceToEye));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.z = -55;
  return { mesh, update: (time: number) => { material.uniforms.time.value = time; } };
}
