import * as THREE from 'three';
import {
  SHERU_BACK_IMG,
  SHERU_CHASE_IMG,
  SHERU_IDLE_IMG,
  SHERU_SIDE_IMG,
  SHERU_WALK_IMG,
} from './constants';

export interface SheruCharAnimInput {
  time: number;
  speed: number; // 0 = idle, ~3.4 = alpha boss walk, ~6+ = horror chase
  chasing: boolean;
  horrorMode: boolean;
  stunned: boolean;
  speaking: boolean;
  brightness: number; // 0.14..1.0 flashlight exposure
  danger: number; // 0..1 proximity/chase intensity
  fogDensity: number;
  cameraPos: THREE.Vector3;
}

export interface SheruCharacterEntity {
  group: THREE.Group;
  facingYaw: number;
  update: (dt: number, input: SheruCharAnimInput) => void;
  dispose: () => void;
}

/**
 * Live2D / Spine-inspired continuous 60fps skeletal mesh deformation shader!
 * Instead of flipping/swapping still images like a slideshow, every region of
 * Sheru Bhai's exact photorealistic body (left/right legs, left/right arms,
 * hips, chest, shoulders, head, flowing mane) articulates smoothly EVERY frame
 * with curved 3D volume, counter-rotation gait, breathing, and clawing lunges!
 */
const VERTEX_SHADER = `
  uniform float uTime;
  uniform float uStride;      // continuous walk/run phase
  uniform float uWalkAmt;     // 0..1 amount of bipedal stride
  uniform float uChaseAmt;    // 0..1 horror chase lunge intensity
  uniform float uBreath;      // continuous breathing wave
  uniform float uBulge;       // 3D cylindrical volume curvature
  uniform float uSpeakShake;  // vocal roar/speech vibration
  uniform float uStunAmt;     // recoil when flashed

  varying vec2 vUv;
  varying float vFogDepth;
  varying float vCurveShade;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float cx = (uv.x - 0.5) * 2.0; // -1 (left) .. +1 (right)
    float side = sign(cx);
    float absX = abs(cx);

    // 1. Subtle 3D cylindrical body volume (never looks like a flat cardboard cutout)
    float bodyEnv = smoothstep(0.0, 0.2, uv.y) * smoothstep(1.0, 0.88, uv.y);
    float bulge = cos(clamp(cx, -1.0, 1.0) * 1.42) * uBulge * bodyEnv;
    pos.z += bulge;

    // 2. Smooth bipedal leg stride (uv.y: 0 = paws on floor .. 0.44 = hips)
    float legMask = 1.0 - smoothstep(0.14, 0.45, uv.y);
    float footMask = 1.0 - smoothstep(0.0, 0.22, uv.y);
    float legSplit = smoothstep(-0.08, 0.08, cx); // 0 = left leg, 1 = right leg
    float legPhase = mix(uStride, uStride + 3.14159265, legSplit);
    float stepSin = sin(legPhase);
    float stepLift = max(0.0, cos(legPhase));

    // Legs step smoothly forward/back in Z, lift off the marble, and shift weight!
    float strideAmp = (0.14 + 0.16 * uChaseAmt) * uWalkAmt;
    pos.z += stepSin * strideAmp * legMask;
    pos.y += stepLift * (0.065 + 0.075 * uChaseAmt) * uWalkAmt * footMask;
    // Slight inward/outward knee sway
    pos.x += stepSin * 0.025 * uWalkAmt * legMask * side;

    // 3. Articulated pelvis / hip weight shift & twist
    float hipMask = smoothstep(0.32, 0.48, uv.y) * (1.0 - smoothstep(0.50, 0.66, uv.y));
    float bodyBob = abs(sin(uStride)) * (0.048 + 0.075 * uChaseAmt) * uWalkAmt;
    float upperMask = smoothstep(0.36, 0.72, uv.y);
    pos.y += bodyBob * upperMask;
    pos.x += sin(uStride) * (0.032 + 0.028 * uChaseAmt) * uWalkAmt * (hipMask + upperMask * 0.45);
    // Twist pelvis slightly on Y around center
    float hipTwist = sin(uStride) * (0.085 + 0.075 * uChaseAmt) * uWalkAmt;
    pos.z += cx * hipTwist * hipMask * 0.35;

    // 4. Independent articulated arm & paw counter-swing (outer sleeves/paws)
    float armBandY = smoothstep(0.22, 0.38, uv.y) * (1.0 - smoothstep(0.62, 0.75, uv.y));
    float armOuter = smoothstep(0.34, 0.62, absX);
    float armMask = armBandY * armOuter;
    float armPhase = mix(uStride + 3.14159265, uStride, legSplit); // counter-swing to legs!
    float armSwing = sin(armPhase) * (0.14 + 0.22 * uChaseAmt) * uWalkAmt;
    // In idle, gentle authoritative breathing drift; in chase, clawing forward reach!
    pos.z += (armSwing + uChaseAmt * 0.24) * armMask;
    pos.y += (cos(armPhase) * 0.038 * uWalkAmt + uChaseAmt * 0.065 * sin(uTime * 6.5 + legSplit * 2.0)) * armMask;
    pos.x += side * (0.015 * uBreath + uChaseAmt * 0.055 * (0.5 + 0.5 * sin(uTime * 5.0 + legSplit * 1.8))) * armMask;

    // 5. Living torso breathing & broad alpha-boss shoulder roll
    float chestMask = smoothstep(0.45, 0.64, uv.y) * (1.0 - smoothstep(0.72, 0.86, uv.y));
    pos.x *= 1.0 + uBreath * 0.022 * chestMask;
    pos.z += uBreath * 0.028 * chestMask;
    pos.y += uBreath * 0.018 * upperMask;
    // Shoulder counter-twist against hips during walk
    float shoulderRoll = -sin(uStride) * (0.055 + 0.045 * uChaseAmt) * uWalkAmt;
    pos.y += cx * shoulderRoll * chestMask * 0.14;
    pos.z += -cx * hipTwist * chestMask * 0.4;

    // 6. Predator forward lean during chase / recoil when stunned
    float leanMask = smoothstep(0.38, 0.92, uv.y);
    pos.z += leanMask * (uWalkAmt * 0.04 + uChaseAmt * 0.22 - uStunAmt * 0.26);

    // 7. Living head tilt, predator tracking gaze & flowing fluffy mane sway!
    float headMask = smoothstep(0.66, 0.88, uv.y);
    float headTilt = sin(uTime * 1.45) * 0.026 + sin(uTime * 3.1) * 0.028 * uChaseAmt;
    pos.x += headTilt * headMask * 0.55;
    pos.y += sin(uTime * 2.1 + uChaseAmt * 4.0) * 0.012 * headMask;
    // Flowing white mane secondary motion on outer hair halo
    float maneEdge = headMask * smoothstep(0.28, 0.78, absX);
    float wind = sin(uTime * (2.6 + uChaseAmt * 5.2) + uv.y * 14.0 + cx * 3.0);
    pos.x += wind * (0.016 + 0.028 * uChaseAmt) * maneEdge;
    pos.z += cos(uTime * 3.1 + uv.y * 10.0) * 0.018 * maneEdge;

    // 8. Vocal roar / Hindi speech tremble on head & jaw
    if (uSpeakShake > 0.01) {
      float jawMask = smoothstep(0.64, 0.84, uv.y);
      pos.x += sin(uTime * 36.0) * 0.014 * uSpeakShake * jawMask;
      pos.y += sin(uTime * 29.0) * 0.011 * uSpeakShake * jawMask;
    }

    // Smooth curved self-shading across rounded silhouette
    vCurveShade = 0.85 + 0.15 * cos(clamp(cx, -1.0, 1.0) * 1.15);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = `
  uniform sampler2D uMapA;
  uniform sampler2D uMapB;
  uniform float uBlend;
  uniform float uFlipX;
  uniform float uTime;
  uniform float uLight;
  uniform float uDanger;
  uniform float uGlitch;
  uniform float uFogDensity;
  uniform vec3 uFogColor;
  uniform float uStun;
  uniform float uEyeGlow;
  uniform float uIsFront;

  varying vec2 vUv;
  varying float vFogDepth;
  varying float vCurveShade;

  vec4 keyColor(sampler2D tex, vec2 uv) {
    vec3 col = texture2D(tex, uv).rgb;
    float maxRB = max(col.r, col.b);
    float greenExcess = col.g - maxRB;
    float alpha = 1.0 - smoothstep(0.09, 0.30, greenExcess);
    col.g = min(col.g, maxRB + 0.018);
    return vec4(col, alpha);
  }

  void main() {
    vec2 uv = vUv;
    if (uFlipX > 0.5) uv.x = 1.0 - uv.x;

    // Subtle horror VHS tracking glitch slices when chasing or close
    if (uGlitch > 0.02) {
      float band = step(0.92, sin(uv.y * 86.0 + uTime * 36.0));
      uv.x += (sin(uTime * 52.0 + uv.y * 30.0) * 0.02 * uGlitch) * band;
    }

    // Smooth dual-texture cross-fade — skip second fetch when settled (2x faster on mobile GPUs!)
    vec4 s;
    if (uBlend >= 0.995) {
      s = keyColor(uMapB, uv);
    } else if (uBlend <= 0.005) {
      s = keyColor(uMapA, uv);
    } else {
      vec4 sA = keyColor(uMapA, uv);
      vec4 sB = keyColor(uMapB, uv);
      float w = smoothstep(0.0, 1.0, uBlend);
      float aMix = mix(sA.a, sB.a, w);
      vec3 cMix = mix(sA.rgb * sA.a, sB.rgb * sB.a, w) / max(0.001, aMix);
      s = vec4(cMix, aMix);
    }
    float alpha = s.a;
    if (alpha < 0.08) discard;
    vec3 col = s.rgb;

    // Moody horror shading + dynamic flashlight pool
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 darkCol = col * mix(vec3(0.28, 0.30, 0.38), vec3(1.08, 1.01, 0.94), uLight) * vCurveShade;

    // Eerie crimson predator rim light when actively chasing
    float edgeRim = smoothstep(0.32, 0.95, abs((vUv.x - 0.5) * 2.0));
    darkCol = mix(darkCol, darkCol * vec3(1.42, 0.66, 0.62) + vec3(0.28, 0.03, 0.02) * edgeRim, uDanger * 0.5);

    // Piercing glowing eyes shining through dark aviators!
    if (uIsFront > 0.5 && uEyeGlow > 0.05) {
      float redEyeMask = smoothstep(0.45, 0.85, col.r) * (1.0 - smoothstep(0.18, 0.5, col.g)) * smoothstep(0.68, 0.88, uv.y);
      darkCol += vec3(1.15, 0.26, 0.04) * redEyeMask * uEyeGlow * 1.45;
    }

    // Blind white overexposure flash when stunned
    darkCol = mix(darkCol, vec3(1.25, 1.38, 1.55) * (0.6 + lum * 0.7), uStun * 0.72);

    // Match dark corridor exponential fog
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    fogFactor = clamp(fogFactor * (1.0 - uEyeGlow * 0.16), 0.0, 0.95);
    vec3 finalCol = mix(darkCol, uFogColor, fogFactor);

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

type PoseKey = 'idle' | 'walk' | 'side' | 'back' | 'chase';

export function createSheruCharacter(
  contactShadowTex: THREE.Texture,
  aniso: number,
  compact = false
): SheruCharacterEntity {
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();

  const loadTex = (url: string) => {
    const t = loader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    return t;
  };

  const textures: Record<PoseKey, THREE.Texture> = {
    idle: loadTex(SHERU_IDLE_IMG),
    walk: loadTex(SHERU_WALK_IMG),
    side: loadTex(SHERU_SIDE_IMG),
    back: loadTex(SHERU_BACK_IMG),
    chase: loadTex(SHERU_CHASE_IMG),
  };

  // Towering 2.48m (~8'1") alpha boss silhouette with smooth skeletal subdivisions
  const charH = 2.48;
  const charW = charH * 0.75;
  const segX = compact ? 18 : 28;
  const segY = compact ? 24 : 36;
  const bodyGeo = new THREE.PlaneGeometry(charW, charH, segX, segY);
  bodyGeo.translate(0, charH * 0.5, 0);

  const bodyMat = new THREE.ShaderMaterial({
    uniforms: {
      uMapA: { value: textures.idle },
      uMapB: { value: textures.idle },
      uBlend: { value: 0 },
      uFlipX: { value: 0 },
      uTime: { value: 0 },
      uStride: { value: 0 },
      uWalkAmt: { value: 0 },
      uChaseAmt: { value: 0 },
      uBreath: { value: 0 },
      uBulge: { value: 0.25 },
      uSpeakShake: { value: 0 },
      uStunAmt: { value: 0 },
      uLight: { value: 0.85 },
      uDanger: { value: 0 },
      uGlitch: { value: 0 },
      uFogDensity: { value: 0.056 },
      uFogColor: { value: new THREE.Color(0x040304) },
      uStun: { value: 0 },
      uEyeGlow: { value: 0.25 },
      uIsFront: { value: 1 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(bodyMesh);

  // Subtle glowing amber-crimson predator eye light casting onto marble & walls
  const eyeLight = new THREE.PointLight(0xff2c0c, 0.5, 8.2);
  eyeLight.position.set(0, 2.02, 0.42);
  group.add(eyeLight);

  // Grounded radial contact shadow beneath his big lion feet
  const shadowGeo = new THREE.PlaneGeometry(1.58, 1.58);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  group.add(shadowDisc);

  let facingYaw = 0;
  let stridePhase = 0;
  let smoothWalk = 0;
  let smoothChase = 0;
  let smoothStun = 0;

  // Cross-fade state (eliminates ALL image-swap popping!)
  let currentPose: PoseKey = 'idle';
  let nextPose: PoseKey = 'idle';
  let blend = 0;
  let lastFlipX = 0;

  const update = (dt: number, input: SheruCharAnimInput) => {
    const isMoving = input.speed > 0.25;
    const isHorror = input.chasing || input.horrorMode;

    // Silky-smooth damped gait weights
    const k = 1 - Math.exp(-8.5 * dt);
    smoothWalk += ((isMoving ? 1 : 0) - smoothWalk) * k;
    smoothChase += ((isHorror ? 1 : 0) - smoothChase) * k;
    smoothStun += ((input.stunned ? 1 : 0) - smoothStun) * k;

    // Continuous 60fps stride phase (NEVER snaps or flips images!)
    const strideRate = THREE.MathUtils.lerp(4.4, 9.2, smoothChase);
    if (smoothWalk > 0.02 || smoothChase > 0.02) {
      stridePhase += dt * strideRate * Math.max(smoothWalk, smoothChase * 0.72);
    }

    // Billboard around Y smoothly so volume stays rich from every angle
    const dxCam = input.cameraPos.x - group.position.x;
    const dzCam = input.cameraPos.z - group.position.z;
    const camAngle = Math.atan2(dxCam, dzCam);
    bodyMesh.rotation.y = camAngle - group.rotation.y;

    let relAngle = camAngle - facingYaw;
    while (relAngle > Math.PI) relAngle -= Math.PI * 2;
    while (relAngle < -Math.PI) relAngle += Math.PI * 2;
    const absRel = Math.abs(relAngle);

    // Choose desired angle pose smoothly (NO walk-flipping!)
    let desiredPose: PoseKey = 'idle';
    let flipX = 0;
    let isFront = 1;

    if (isHorror) {
      if (absRel > 2.2) {
        desiredPose = 'back';
        isFront = 0;
      } else {
        desiredPose = 'chase';
        isFront = 1;
      }
    } else if (absRel > 2.15) {
      desiredPose = 'back';
      isFront = 0;
    } else if (absRel > 0.92) {
      desiredPose = 'side';
      flipX = relAngle > 0 ? 0 : 1;
      isFront = 0;
    } else if (isMoving) {
      desiredPose = 'walk';
      isFront = 1;
    } else {
      desiredPose = 'idle';
      isFront = 1;
    }

    // Smooth cross-fade transition whenever pose changes
    if (desiredPose !== nextPose) {
      currentPose = nextPose;
      nextPose = desiredPose;
      blend = 0;
      bodyMat.uniforms.uMapA.value = textures[currentPose];
      bodyMat.uniforms.uMapB.value = textures[nextPose];
    }
    if (blend < 1) {
      blend = Math.min(1, blend + dt * 6.4);
    }
    // Only apply horizontal mirror on side profile angle flips
    if (desiredPose === 'side') {
      lastFlipX = flipX;
    } else if (blend > 0.5) {
      lastFlipX = 0;
    }

    const breath = Math.sin(input.time * (isHorror ? 5.6 : 1.95));

    // Organic grounded shadow pulsing subtly with stride bob
    shadowDisc.scale.setScalar(1 + Math.abs(Math.sin(stridePhase)) * 0.08 * smoothWalk);

    if (input.stunned) {
      bodyMesh.position.set(Math.sin(input.time * 32) * 0.05, 0, 0);
      bodyMesh.rotation.z = Math.sin(input.time * 22) * 0.055;
    } else {
      bodyMesh.position.set(0, 0, 0);
      bodyMesh.rotation.z = Math.sin(stridePhase) * (0.016 + 0.025 * smoothChase) * smoothWalk;
    }

    const u = bodyMat.uniforms;
    u.uBlend.value = blend;
    u.uFlipX.value = lastFlipX;
    u.uIsFront.value = isFront;
    u.uTime.value = input.time;
    u.uStride.value = stridePhase;
    u.uWalkAmt.value = smoothWalk;
    u.uChaseAmt.value = smoothChase;
    u.uBreath.value = breath;
    u.uSpeakShake.value = input.speaking ? 1.0 : 0.0;
    u.uStunAmt.value = smoothStun;
    u.uLight.value = input.brightness;
    u.uDanger.value = input.danger;
    u.uGlitch.value = input.stunned
      ? 0.85
      : isHorror
      ? 0.25 + input.danger * 0.6
      : input.danger * 0.14;
    u.uFogDensity.value = input.fogDensity;
    u.uStun.value = input.stunned ? 0.72 + Math.sin(input.time * 26) * 0.24 : 0;
    u.uEyeGlow.value = isHorror ? 1.3 : 0.28;

    // Eye light sits cleanly in front of Sheru's face facing camera
    eyeLight.position.set(Math.sin(camAngle) * 0.38, 2.0, Math.cos(camAngle) * 0.38);
    eyeLight.intensity = input.stunned
      ? 0
      : isHorror
      ? 1.75 + Math.sin(input.time * 16) * 0.45
      : 0.42;
  };

  const dispose = () => {
    for (const tex of Object.values(textures)) {
      tex.dispose();
    }
    bodyGeo.dispose();
    bodyMat.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
  };

  return {
    group,
    get facingYaw() {
      return facingYaw;
    },
    set facingYaw(v: number) {
      facingYaw = v;
    },
    update,
    dispose,
  };
}
