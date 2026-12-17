export type MotionMode = 'orbit' | 'dolly' | 'swing' | 'still';

export interface DepthField {
  width: number;
  height: number;
  values: Float32Array;
}

export interface CameraPose {
  camX: number;
  camY: number;
  camZ: number;
  fov: number;
}

export interface ParallaxState {
  renderer: 'webgl' | '2d' | 'none';
  motion: MotionMode;
  strength: number;
  pointerX: number;
  pointerY: number;
  hasImage: boolean;
  hasDepth: boolean;
  reducedMotion: boolean;
}

export declare class DepthParallaxPhotoElement extends HTMLElement {
  static observedAttributes: string[];
  src: string;
  depthSrc: string;
  strength: number;
  motion: MotionMode;
  aspect: string;
  gyro: boolean;
  disabled: boolean;
  meshDensity: number;
  crossOrigin: string;

  setPointer(x: number, y: number, immediate?: boolean): void;
  resetPose(immediate?: boolean): void;
  setDepthData(values: Float32Array, width: number, height: number, regularize?: boolean): void;
  requestGyroPermission(): Promise<'granted' | 'denied' | 'unsupported'>;
  getState(): ParallaxState;
}

export declare function registerDepthParallaxPhoto(tagName?: string): boolean;
export declare function clamp(value: number, min: number, max: number): number;
export declare function clamp01(value: number): number;
export declare function smoothstep(edge0: number, edge1: number, x: number): number;
export declare function damp(current: number, target: number, lambda: number, dt: number): number;
export declare function resolveAspectRatio(aspectAttr: string | null | undefined, imgWidth?: number, imgHeight?: number): number;
export declare function createPerspectiveMatrix(fovDeg: number, aspect: number, near: number, far: number): Float32Array;
export declare function createLookAtMatrix(
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  centerX?: number,
  centerY?: number,
  centerZ?: number,
  upX?: number,
  upY?: number,
  upZ?: number,
): Float32Array;
export declare function multiplyMat4(a: Float32Array, b: Float32Array): Float32Array;
export declare function computeFrustumPlaneScale(fovDeg: number, camZ: number, viewAspect: number): { width: number; height: number };
export declare function computeCameraPose(
  mode: MotionMode,
  phase: number,
  pointerX: number,
  pointerY: number,
  strength?: number,
): CameraPose;
export declare function mapGyroToPointer(
  beta: number,
  gamma: number,
  baseline?: { beta: number; gamma: number } | null,
  maxTiltDeg?: number,
): { x: number; y: number };
export declare function generatePlaneGrid(cols?: number, rows?: number): {
  positions: Float32Array;
  indices: Uint16Array;
  cols: number;
  rows: number;
};
export declare function createRadialDomeDepth(width?: number, height?: number): DepthField;
export declare function dilateDepthField(values: Float32Array, width: number, height: number, passes?: number): Float32Array;
export declare function smoothDepthField(values: Float32Array, width: number, height: number, passes?: number): Float32Array;
export declare function regularizeDepthField(raw: Float32Array, width: number, height: number): DepthField;
