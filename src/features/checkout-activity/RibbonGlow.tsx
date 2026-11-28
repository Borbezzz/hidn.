'use client'

import { useEffect, useRef } from 'react'
import styles from './RibbonGlow.module.css'

// Ribbon Glow — Originkit
const VERT_SRC = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() { gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }
`

const FIELD_SRC = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uC1;
uniform vec3 uC2;
uniform float uSize;
uniform float uAngle;
uniform vec2 uMouse;
uniform float uOn;
uniform float uReach;
uniform vec2 uVel;
out vec4 o;

const float TAU = 6.28318530718;
const float LAYERS = 84.0;
const float TWIST = 1.25;
const float DRAG = 0.18;
const float GAIN = 0.62;
const vec2 CENTRE = vec2(-0.62, 0.24);
const float TILT = 0.6;
const float ZOOM = 1.05;
const float THETA = 2.13;
const float SHEAR = 0.963;
const float SHRINK = 0.953;
const vec2 WARP_FREQ = vec2(0.42, 2.4);
const vec2 WARP_AMP = vec2(0.13, 0.027);
const vec2 ASPECT = vec2(2.1, 0.17);
const float OFFSET = 0.36;
const float GLOW = 0.0021;
const float SOFT = 0.0019;
const float FALLOFF = 0.37;
const float PHASE = 12.0;
const float CYCLE = 0.16;
const float HUE_TRAVEL = 2.0;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

void main() {
  vec2 R = uRes;
  vec2 pos = (gl_FragCoord.xy - 0.5 * R) / R.y;

  // The plane swirls around the pointer and is dragged by its motion. Skipped
  // outright at zero weight: mouse + (pos - mouse) does not round-trip, so
  // Hover 0 would still nudge the frame by a float ulp.
  vec2 d = pos - uMouse;
  float w = uOn * exp(-dot(d, d) / (uReach * uReach));
  if (w > 1e-4) pos = uMouse + rot(w * TWIST) * d * (1.0 - 0.3 * min(w, 1.0)) - uVel * min(w, 1.0) * DRAG;

  pos = rot(uAngle) * pos / uSize;
  float t = uTime * 0.49 + PHASE;
  float breath = (-sin(uTime * 0.735) + sin(uTime * 0.49 + 1.0)) * 0.25 + 0.5;
  vec2 u = rot(TILT) * ((pos - CENTRE) * (ZOOM - breath * 0.085));
  mat2 fold = mat2(cos(THETA), sin(THETA), -SHEAR, cos(THETA));

  vec3 col = vec3(0.0);
  for (float i = 1.0; i <= LAYERS; i += 1.0) {
    u.x -= sin(u.y * WARP_FREQ.x + t + i * 0.007) * WARP_AMP.x;
    u.y -= sin(u.x * WARP_FREQ.y - t + i * 0.02) * WARP_AMP.y;
    u = fold * u * SHRINK;
    vec2 q = (u - vec2(OFFSET + breath * 0.1, 0.0)) * ASPECT;
    float g = GLOW / (dot(q, q) + SOFT) * (0.25 + breath * 0.4);
    float r = length(u);
    float k = sin(i * CYCLE + t * 1.2 + r * HUE_TRAVEL) * 0.5 + 0.5;
    col += g * mix(uC1, uC2, k) * (0.62 + 0.5 * k) * exp2(-r * FALLOFF);
  }
  vec3 x = max(col * GAIN, 0.0);
  col = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(0.85, 0.92, 0.98));
  col *= 1.0 - smoothstep(0.5, 1.6, length(pos)) * 0.07;
  o = vec4(col, 1.0);
}
`

const FINISH_SRC = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uBg;
out vec4 o;

float ign(vec2 p, float f) { p += 5.588238 * mod(f, 64.0); return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y)); }

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec3 L = max(texture(uField, frag / uRes).rgb, 0.0);
  vec3 col = uBg + L * (1.0 - uBg);
  col += (ign(frag, floor(uTime * 24.0)) - 0.5) / 255.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`

function createProgram(gl: WebGL2RenderingContext, fragment: string) {
  const program = gl.createProgram()
  if (!program) return null

  for (const [type, source] of [[gl.VERTEX_SHADER, VERT_SRC], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) {
      gl.deleteProgram(program)
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }

  gl.linkProgram(program)
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program
  gl.deleteProgram(program)
  return null
}

function uniformLocations(gl: WebGL2RenderingContext, program: WebGLProgram, names: string[]) {
  return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]))
}

export function RibbonGlow({ variant = 'intake' }: { variant?: 'intake' | 'trace' | 'comparison' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const gl = canvas?.getContext('webgl2', { alpha: false, antialias: false, depth: false })
    if (!canvas || !gl) return

    const field = createProgram(gl, FIELD_SRC)
    const finish = createProgram(gl, FINISH_SRC)
    const framebuffer = gl.createFramebuffer()
    const texture = gl.createTexture()
    const vao = gl.createVertexArray()
    const dispose = () => {
      gl.deleteProgram(field)
      gl.deleteProgram(finish)
      gl.deleteFramebuffer(framebuffer)
      gl.deleteTexture(texture)
      gl.deleteVertexArray(vao)
    }
    if (!field || !finish || !framebuffer || !texture || !vao) return dispose

    const fieldUniforms = uniformLocations(gl, field, ['uRes', 'uTime', 'uC1', 'uC2', 'uSize', 'uAngle', 'uMouse', 'uOn', 'uReach', 'uVel'])
    const finishUniforms = uniformLocations(gl, finish, ['uField', 'uRes', 'uTime', 'uBg'])
    gl.useProgram(field)
    gl.uniform3f(fieldUniforms.uC1, 47 / 255, 211 / 255, 242 / 255)
    gl.uniform3f(fieldUniforms.uC2, 84 / 255, 139 / 255, 1)
    gl.uniform1f(fieldUniforms.uSize, 1)
    gl.uniform1f(fieldUniforms.uAngle, -Math.PI)
    gl.useProgram(finish)
    gl.uniform1i(finishUniforms.uField, 0)
    gl.uniform3f(finishUniforms.uBg, 10 / 255, 14 / 255, 25 / 255)

    gl.bindVertexArray(vao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    let halfFloat = Boolean(gl.getExtension('EXT_color_buffer_float'))
    let fieldWidth = 0
    let fieldHeight = 0

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const pointer = { x: 0, y: 0, active: false }
    let x = 0
    let y = 0
    let vx = 0
    let vy = 0
    let hover = 0
    let last = 0
    let time = 0
    let frame = 0
    let drawn = false

    const draw = (now: number) => {
      frame = motion.matches ? 0 : requestAnimationFrame(draw)
      if (!motion.matches && last && now - last < 30) return
      const dt = motion.matches || !last ? 0 : Math.min((now - last) / 1000, .05)
      last = now
      time = motion.matches ? 0 : (time + dt * .65) % 3600

      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (!width || !height) return

      const scale = Math.min(window.devicePixelRatio || 1, 1.5, 1600 / Math.max(width, height))
      const renderWidth = Math.max(2, Math.round(width * scale))
      const renderHeight = Math.max(2, Math.round(height * scale))
      if (canvas.width !== renderWidth || canvas.height !== renderHeight) {
        canvas.width = renderWidth
        canvas.height = renderHeight
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      const nextWidth = Math.round(renderWidth / 2)
      const nextHeight = Math.round(renderHeight / 2)
      if (nextWidth !== fieldWidth || nextHeight !== fieldHeight) {
        fieldWidth = nextWidth
        fieldHeight = nextHeight
        if (halfFloat) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, fieldWidth, fieldHeight, 0, gl.RGBA, gl.HALF_FLOAT, null)
          halfFloat = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
        }
        if (!halfFloat) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fieldWidth, fieldHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        }
      }

      if (pointer.active && hover < .02) {
        x = pointer.x
        y = pointer.y
      }
      const ease = 1 - Math.exp(-dt * 16)
      const dx = (pointer.x - x) * ease
      const dy = (pointer.y - y) * ease
      x += dx
      y += dy
      if (dt) {
        const drag = 1 - Math.exp(-dt * 8)
        vx += (dx / dt - vx) * drag
        vy += (dy / dt - vy) * drag
        hover += (Number(pointer.active) - hover) * (1 - Math.exp(-dt * 5))
      }
      const velocityScale = Math.max(height, Math.hypot(vx, vy) / 3)

      gl.viewport(0, 0, fieldWidth, fieldHeight)
      gl.useProgram(field)
      gl.uniform2f(fieldUniforms.uRes, fieldWidth, fieldHeight)
      gl.uniform1f(fieldUniforms.uTime, time)
      gl.uniform2f(fieldUniforms.uMouse, (x - width / 2) / height, (height / 2 - y) / height)
      gl.uniform1f(fieldUniforms.uOn, motion.matches ? 0 : hover * .6)
      gl.uniform1f(fieldUniforms.uReach, 240 / height)
      gl.uniform2f(fieldUniforms.uVel, vx / velocityScale, -vy / velocityScale)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, renderWidth, renderHeight)
      gl.useProgram(finish)
      gl.uniform2f(finishUniforms.uRes, renderWidth, renderHeight)
      gl.uniform1f(finishUniforms.uTime, time)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (!drawn) {
        drawn = true
        canvas.dataset.ready = 'true'
      }
    }

    const restart = () => {
      cancelAnimationFrame(frame)
      last = 0
      frame = requestAnimationFrame(draw)
    }
    const resize = new ResizeObserver(() => {
      if (motion.matches) restart()
    })
    const move = (event: PointerEvent) => {
      if (motion.matches || event.pointerType === 'touch') return
      const bounds = canvas.getBoundingClientRect()
      pointer.x = event.clientX - bounds.left
      pointer.y = event.clientY - bounds.top
      pointer.active = pointer.x >= 0 && pointer.x <= bounds.width && pointer.y >= 0 && pointer.y <= bounds.height
    }
    const leave = (event: PointerEvent) => {
      if (!event.relatedTarget) pointer.active = false
    }
    const loseContext = () => {
      cancelAnimationFrame(frame)
      delete canvas.dataset.ready
      resize.disconnect()
      motion.removeEventListener('change', restart)
    }

    resize.observe(canvas)
    motion.addEventListener('change', restart)
    window.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerout', leave)
    canvas.addEventListener('webglcontextlost', loseContext)
    restart()

    return () => {
      loseContext()
      window.removeEventListener('pointermove', move)
      document.removeEventListener('pointerout', leave)
      canvas.removeEventListener('webglcontextlost', loseContext)
      dispose()
    }
  }, [])

  return <canvas ref={canvasRef} className={styles.ribbon} data-variant={variant} aria-hidden="true" />
}
