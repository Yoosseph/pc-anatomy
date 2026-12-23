import * as T from 'three';
import { buildModel, type Piece } from './models';
import { resolvePickNear } from './picking.ts';
import { scheduleRaycastAcceleration } from './raycast-acceleration.ts';
import { tapIntent } from './pointer-intent.ts';
import {
  labelSignature,
  placeLabels,
  type LabelCandidate,
  type PartLabel,
} from './inventory-labels.ts';
import { airflowShown, airflowStrength } from './airflow.ts';
import { powerStrength, visiblePowerRoutes } from './power-flow-policy.ts';
import type { PowerTick } from './power-flow.ts';
import { byId, openLevel } from './manifest';
import { towerKey } from './desktop-build.ts';
import type { ExplorerState, Selection } from './explorer-state.ts';
import { isPhysical, levels } from './levels.ts';
import { smoothstep } from './layout';
import {
  ModelPoseCache,
  createModelShelf,
  shelfLimit,
  settledAmount,
  disposeModelResources,
  laidOutAmount,
  piecePosture,
  posedModelBounds,
  prepareModelInventory,
  ModelStageScratch,
} from './model-stage';
import {
  animateObjects,
  collectAnimatedObjects,
  configureStageLighting,
  createStageLoop,
  createStageRuntime,
  defaultCameraDirection,
  fitCameraToBounds,
  pointerMoved,
} from './stage-runtime.ts';
/**
 * How far off a part you may point and still mean it, in CSS pixels.
 *
 * A mouse gets a few pixels of slack, enough to catch a resistor without the
 * cursor sticking to everything it passes. A finger gets more: the browser
 * reports one contact point for a touch about 9 mm across, and it is rarely
 * where the viewer thought they were aiming.
 */
const MOUSE_AIM = 8,
  TOUCH_AIM = 14;

export type SceneCallbacks = {
  select: (selection: Selection | null, intent: 'open' | 'inspect') => void;
  /** The isolate-and-close-in ramp has finished; open the deeper scale now. */
  dived: () => void;
  hover: (name: string | null, x: number, y: number, opens: boolean) => void;
  stats: (visible: number) => void;
  error: (message: string) => void;
  /** Names for the laid-out parts, or an empty list when there are none. */
  labels?: (labels: PartLabel[]) => void;
};

/** How far laid out the parts must be before they are named. */
const LABELS_FROM = 0.97;

function hasTransmission(root: T.Object3D) {
  let found = false;
  root.traverse((object) => {
    if (!(object instanceof T.Mesh)) return;
    for (const material of [object.material].flat())
      if (material instanceof T.MeshPhysicalMaterial && material.transmission)
        found = true;
  });
  return found;
}

/**
 * What a built model is parked and compared under. The tower is a different
 * model for each card and supply installed in it; every other scale is one.
 */
const modelKey = (state: ExplorerState) =>
  state.level === 'pc' ? 'pc:' + towerKey(state.build) : state.level;

export function createViewer(
  host: HTMLDivElement,
  initial: ExplorerState,
  callbacks: SceneCallbacks,
) {
  const runtime = createStageRuntime(host, callbacks.error);
  const { scene, renderer, key, camera, controls } = runtime;
  let state = initial,
    model = buildModel(state.level, state.build),
    amount = state.explode / 100,
    autoCamera = true,
    dragStart: [number, number] = [0, 0],
    rightDragStart: [number, number] = [0, 0],
    rightGestureMoved = false,
    activePointer: number | null = null,
    gestureMoved = false,
    pointerPosition: { clientX: number; clientY: number } | null = null,
    hovered: Piece | null = null;
  // Route eligibility changes with explorer state, not with the frame clock.
  let powerRoutes = visiblePowerRoutes(state);
  /**
   * Descending is one continuous move, not a cut. `out` shrinks everything
   * except the part being opened while the camera closes in on it, leaving it
   * alone on the stage; `in` grows the deeper scale back up in its place. The
   * ramp lives here rather than in React so it does not re-render every frame.
   */
  let dive: { concept: string; t: number; phase: 'out' | 'in' } | null = null;
  const OUT_SECONDS = 0.8,
    IN_SECONDS = 0.62;
  const ease = (t: number) => t * t * (3 - 2 * t);
  scene.add(model.root);
  const selectedBox = new T.Box3Helper(new T.Box3(), 0xeab878),
    hoverBox = new T.Box3Helper(new T.Box3(), 0xc4d8e3);
  selectedBox.visible = false;
  hoverBox.visible = false;
  scene.add(selectedBox, hoverBox);
  revealWhenCompiled(model.root);
  const targetPosition = new T.Vector3(),
    targetLook = new T.Vector3(),
    bounds = new T.Box3(),
    v = new T.Vector3(),
    cameraDirection = new T.Vector3(),
    color = new T.Color();
  const raycaster = new T.Raycaster(),
    pointer = new T.Vector2();
  const stageScratch = new ModelStageScratch();
  let poses = new ModelPoseCache(model, state.level),
    cancelAcceleration = scheduleRaycastAcceleration(model.root);
  /** The view the pointer was last resolved against. */
  const hoverView = new T.Matrix4();
  const shelf = createModelShelf(shelfLimit());
  let fitDirty = true,
    colorsDirty = true,
    hoverPending = false;
  const colorBatches = new Set<T.InstancedMesh>();
  const activeTouches = new Set<number>(),
    selectionBounds = new T.Box3();
  const boundsPieces: Piece[] = [];
  const boxCenter = new T.Vector3(),
    boxSize = new T.Vector3();
  function matches(p: Piece, selection: Selection | null) {
    return (
      !!selection &&
      p.concept === selection.concept &&
      (selection.instance === undefined || selection.instance === p.instance)
    );
  }
  function shown(p: Piece) {
    return (
      state.visible.includes(byId[p.concept].category) &&
      !state.hidden.includes(p.concept) &&
      (!state.isolated || matches(p, state.selection)) &&
      (p.reveal === 0 || state.explode / 100 > p.reveal)
    );
  }
  function disposeModel() {
    cancelAcceleration();
    disposeModelResources(model);
    scene.remove(model.root);
  }
  /** Which set of pieces the shelves were last packed for. */
  let layoutSignature = '';
  function refresh() {
    poses.invalidate();
    fitDirty = colorsDirty = true;
    configureStageLighting(runtime, state.level);
    const visible = model.pieces.filter(shown);
    // Packing the shelves is the one expensive thing in here, and `refresh`
    // runs on every state change, which includes every step of the explode
    // slider. The packing only depends on which pieces are on stage and on the
    // shape of the viewport, so it is redone when one of those changes and not
    // sixty times a second while the parts are in flight.
    const aspect = host.clientWidth / host.clientHeight;
    const signature =
      state.level +
      '|' +
      aspect.toFixed(3) +
      '|' +
      visible.map((p) => p.key).join(',');
    if (signature !== layoutSignature) {
      layoutSignature = signature;
      prepareModelInventory(model, state.level, aspect, visible);
    }
    for (const p of model.pieces) p.visible = shown(p);
    for (const child of model.root.children)
      // Airflow is scenery too, but it fades on its own curve in `render`,
      // which is finer grained than this and would fight with it.
      if (
        child.userData.contextFrame &&
        !child.userData.airflowTick &&
        !child.userData.powerTick
      )
        child.visible =
          visible.length > 0 && !state.isolated && state.explode < 20;
    callbacks.stats(visible.length);
    host.dataset.cameraSettled = 'false';
    host.dataset.visible = String(visible.length);
    host.dataset.level = state.level;
    host.dataset.componentTypes = String(
      new Set(visible.map((p) => p.concept)).size,
    );
    loop.wake();
    autoCamera = true;
  }
  /**
   * How far the parts have settled onto the shelves, 0 to 1.
   *
   * It starts where the explosion finishes (`smoothstep(0.22, 0.68, …)` above)
   * rather than at 0.8. The gap between the two left the slider doing nothing
   * at all between 68% and 80% and then moving every part at once over the
   * last fifth, which is what read as a pause followed by a lurch.
   */
  const posture = (piece: Piece, grid: number) =>
    piecePosture(piece, grid, stageScratch.extent, stageScratch.centre);
  function fit() {
    let focus = state.focusRevision > 0 && !!state.selection;
    boundsPieces.length = 0;
    for (const piece of model.pieces)
      if (piece.visible && (!focus || matches(piece, state.selection)))
        boundsPieces.push(piece);
    if (!boundsPieces.length) {
      focus = false;
      for (const piece of model.pieces)
        if (piece.visible) boundsPieces.push(piece);
    }
    posedModelBounds(
      model,
      state.level,
      state.explode / 100,
      bounds,
      stageScratch,
      boundsPieces,
    );
    const size = bounds.getSize(v);
    const cameraProfile = levels[state.level].camera;
    const direction =
      // Diagrams read from directly above once they are fully separated.
      // Hardware does not: it is laid out in depth, so stay on the orbit.
      state.explode > 85 && !isPhysical(state.level)
        ? cameraDirection.set(0, 1, 0.001)
        : state.view === 'top'
          ? cameraDirection.set(0, 1, 0.001)
          : state.view === 'front'
            ? cameraDirection.set(0, 0.05, 1)
            : state.view === 'back'
              ? cameraDirection.set(...(cameraProfile?.back ?? [0, 0.05, -1]))
              : cameraProfile?.direction && !focus
                ? cameraDirection.set(...cameraProfile.direction)
                : state.level === 'motherboard' && state.explode < 15 && !focus
                  ? cameraDirection.set(0.18, 1.9, 0.55)
                  : // Look down on something flat like a card; stand nearer eye
                    // level for something tall like a tower, or the lid is all
                    // you see.
                    defaultCameraDirection(size, cameraDirection);
    // A selected part needs breathing room inside the smaller stage left by
    // the detail panel. The old 0.8 multiplier cropped focused parts at every
    // edge, even though the ordinary whole-model fit looked intentional.
    const padding =
      cameraProfile?.padding && !focus
        ? cameraProfile.padding
        : focus
          ? 1.16
          : [
                'card',
                'rx9070',
                'arcb580',
                'nvme',
                'dimm',
                'dram',
                'banks',
                'bank',
                'cell',
                'ddr4',
                'ddr4dram',
                'ddr4banks',
                'ddr4array',
                'ddr4cell',
              ].includes(state.level) && camera.aspect < 1
            ? 1.05
            : 0.8;
    fitCameraToBounds(
      bounds,
      camera,
      targetPosition,
      targetLook,
      direction,
      v,
      padding,
      cameraProfile?.minimumDistance ?? (focus ? 3.2 : 6),
    );
  }
  function boxFor(p: Piece, target: T.Box3) {
    // Use the part's authored bounds instead of measuring its descendants on
    // every frame. A rotating impeller changes its live axis-aligned bounds as
    // each blade turns, which made the hover outline breathe in and out even
    // though the fan itself never changed size.
    const s = p.object.scale.x;
    const { extent, centre } = posture(p, laidOutAmount(amount));
    target.setFromCenterAndSize(
      boxCenter.copy(p.object.position).addScaledVector(centre, s),
      boxSize.copy(extent).multiplyScalar(s).addScalar(0.018),
    );
  }
  let animated: T.Object3D[] = [];
  /**
   * The airflow groups' own tick functions. Gathered with the rotors because
   * they are the same kind of thing: something the model knows how to animate
   * that the scene only has to supply a clock to.
   */
  let flows: ((seconds: number, strength: number) => void)[] = [];
  let powerFlows: PowerTick[] = [];
  const collectAnimations = () => {
    animated = collectAnimatedObjects(model.root);
    flows = [];
    powerFlows = [];
    model.root.traverse((object) => {
      if (object.userData.powerTick)
        powerFlows.push(object.userData.powerTick as PowerTick);
      if (object.userData.airflowTick)
        flows.push(
          object.userData.airflowTick as (
            seconds: number,
            strength: number,
          ) => void,
        );
    });
  };
  collectAnimations();
  /**
   * Keep a newly built model off the stage until its shaders are ready.
   *
   * Drawing a model compiles each new shader on first use and waits for it
   * before compiling the next: about two thirds of a second the first time a
   * notebook appeared, on top of building it. `compileAsync` hands them all
   * to the driver at once and lets the main thread go while they compile. A
   * parked model comes back with its programs still compiled and skips this.
   *
   * Transmissive glass makes three.js draw every opaque part a second time
   * into a render target, with its own untone-mapped shader variants that
   * `compileAsync` never sees. On the desktop those were 30 of its 47 programs
   * and over five seconds of the first frame, so they are compiled here too,
   * by compiling again with a render target bound.
   */
  function revealWhenCompiled(root: T.Object3D) {
    // Compile the whole stage, with the model on it and visible: its own point
    // lights are part of every shader's key. A hidden model's lights are not
    // counted, and compiling it as a separate object counts them twice.
    // Materials that already have programs cost a cache lookup.
    const compiling = [renderer.compileAsync(scene, camera)];
    if (hasTransmission(root)) {
      const target = new T.WebGLRenderTarget(1, 1);
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      compiling.push(renderer.compileAsync(scene, camera));
      renderer.setRenderTarget(previous);
      target.dispose();
    }
    root.visible = false;
    const reveal = () => {
      clearTimeout(fallback);
      root.visible = true;
      loop.wake();
    };
    // Never leave a model hidden: past this, drawing it compiles what is left,
    // as it always used to.
    const fallback = setTimeout(reveal, 5000);
    Promise.all(compiling).then(reveal, reveal);
  }
  function render(seconds: number, dt: number, reducedMotion: boolean) {
    amount = settledAmount(amount, state.explode / 100, dt, reducedMotion);
    let changed = Math.abs(amount - state.explode / 100) > 0.0001;
    // A dive into a model still compiling waits for it to appear.
    if (dive && model.root.visible) {
      dive.t = reducedMotion
        ? 1
        : Math.min(
            1,
            dive.t + dt / (dive.phase === 'out' ? OUT_SECONDS : IN_SECONDS),
          );
      changed = true;
      if (dive.t >= 1) {
        const finished = dive;
        dive = dive.phase === 'in' ? null : dive;
        if (finished.phase === 'out') {
          // Hold the stage cleared while React swaps in the deeper scale.
          dive = { ...finished, t: 1 };
          callbacks.dived();
        }
      }
    }
    // Shadows fade out as the parts lay themselves out. They used to switch
    // off the moment the slider passed 80, and `castShadow` is a shader define:
    // flipping it makes three.js recompile every material in the scene, which
    // on a first pass froze the viewer for about a second right at the point
    // the reader was dragging through. Intensity is a uniform and costs
    // nothing to animate, and once it reaches zero the shadow pass is skipped
    // as well, which is the performance the switch was there for.
    const shadowFade = isPhysical(state.level)
      ? 1 - smoothstep(0.62, 0.9, amount)
      : 0;
    key.shadow.intensity = shadowFade;
    renderer.shadowMap.autoUpdate = shadowFade > 0.002;

    const poseChanged = poses.update(
      amount,
      dive
        ? (p) =>
            dive!.phase === 'out'
              ? p.concept === dive!.concept
                ? 1
                : 1 - ease(dive!.t)
              : ease(dive!.t)
        : undefined,
    );
    colorBatches.clear();
    let selected = false;
    selectedBox.box.makeEmpty();
    for (const p of model.pieces) {
      if (p.batch && colorsDirty) {
        color.set(
          matches(p, state.selection)
            ? '#ffd790'
            : hovered === p
              ? '#d3e9ff'
              : '#ffffff',
        );
        p.batch.setColorAt(p.index!, color);
        colorBatches.add(p.batch);
      }
      if (matches(p, state.selection) && p.visible) {
        boxFor(p, selectionBounds);
        selectedBox.box.union(selectionBounds);
        selected = true;
      }
    }
    for (const batch of colorBatches)
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
    colorsDirty = false;
    if (!reducedMotion && animated.length) {
      const animating = animateObjects(animated, seconds);
      // Operating parts keep the scene alive. requestAnimationFrame pauses in
      // background tabs, and reduced-motion users receive the static model.
      changed ||= animating;
    }
    // Airflow describes a machine that is closed, so it goes as soon as this
    // one starts to open, and it follows the fans: switch Cooling off and the
    // arrows leave with the parts that were making them.
    if (flows.length) {
      const strength =
        airflowShown(state.airflow, state.level) &&
        !state.isolated &&
        state.visible.includes('Cooling')
          ? airflowStrength(amount)
          : 0;
      // Reduced motion gets the chevrons, standing still.
      for (const tick of flows) tick(reducedMotion ? 0 : seconds, strength);
      if (strength > 0.002 && !reducedMotion) changed = true;
    }
    if (powerFlows.length) {
      const strength = dive ? 0 : powerStrength(amount);
      for (const tick of powerFlows)
        tick(reducedMotion ? 0 : seconds, strength, powerRoutes);
      host.dataset.powerRoutes = strength > 0.002 ? powerRoutes.join(',') : '';
      if (powerRoutes.length && strength > 0.002 && !reducedMotion)
        changed = true;
    } else host.dataset.powerRoutes = '';
    selectedBox.visible = selected;
    hoverBox.visible = !!hovered && hovered.visible;
    if (hovered) boxFor(hovered, hoverBox.box);
    if (autoCamera) {
      if (fitDirty) {
        fit();
        fitDirty = false;
      }
      if (dive?.phase === 'in' && dive.t === 0)
        camera.position.copy(targetLook).lerp(targetPosition, 0.5);
      const blend = reducedMotion ? 1 : 1 - Math.exp(-9 * dt);
      camera.position.lerp(targetPosition, blend);
      controls.target.lerp(targetLook, blend);
      changed ||= camera.position.distanceToSquared(targetPosition) > 0.00001;
    }
    controls.update();
    camera.updateMatrixWorld();
    model.root.updateMatrixWorld(true);
    // Keep names attached to the part under the cursor as the assembly or the
    // view moves. Spinning fans and airflow alone do not move what is under
    // it, and re-picking on their frames cost several rays per frame.
    const viewChanged = !hoverView.equals(camera.matrixWorld);
    hoverView.copy(camera.matrixWorld);
    if (
      pointerPosition &&
      activePointer === null &&
      (hoverPending || poseChanged || viewChanged)
    ) {
      updateHover(pointerPosition);
      hoverPending = false;
    }
    renderer.render(scene, camera);
    reportLabels();
    host.dataset.cameraSettled = String(
      !autoCamera || camera.position.distanceToSquared(targetPosition) < 0.0001,
    );
    host.dataset.transitioning = String(!!dive);
    host.dataset.drawCalls = String(renderer.info.render.calls);
    host.dataset.triangles = String(renderer.info.render.triangles);
    // Which model is on the stage, so a test can tell a rebuild from a redraw.
    host.dataset.model = modelKey(state);
    host.dataset.programs = String(renderer.info.programs?.length ?? 0);
    host.dataset.explode = String(Math.round(amount * 100));
    return changed || colorsDirty;
  }
  let labelsShown = '';
  const projected = new T.Vector3(),
    corner = new T.Vector3(),
    labelBox = new T.Box3();
  /**
   * Name the parts once they are laid out. Measured after the frame is drawn,
   * so the names sit where the parts are, and only reported when they move.
   */
  function reportLabels() {
    if (!callbacks.labels) return;
    let next: PartLabel[] = [];
    if (
      isPhysical(state.level) &&
      !dive &&
      !state.isolated &&
      amount >= LABELS_FROM &&
      state.explode >= 100
    ) {
      const w = host.clientWidth,
        h = host.clientHeight;
      const candidates: LabelCandidate[] = [];
      for (const p of model.pieces) {
        if (!p.visible) continue;
        boxFor(p, labelBox);
        labelBox.getCenter(projected).project(camera);
        if (projected.z > 1) continue;
        corner.copy(labelBox.max).project(camera);
        candidates.push({
          concept: p.concept,
          instance: p.instance,
          name: byId[p.concept].shortName,
          x: ((projected.x + 1) / 2) * w,
          y: ((1 - projected.y) / 2) * h,
          size: Math.hypot(
            ((corner.x - projected.x) * w) / 2,
            ((corner.y - projected.y) * h) / 2,
          ),
        });
      }
      next = placeLabels(candidates, w, h);
    }
    const signature = labelSignature(next);
    if (signature === labelsShown) return;
    labelsShown = signature;
    callbacks.labels(next);
  }
  const loop = createStageLoop(
    controls,
    () => {
      autoCamera = false;
    },
    render,
  );
  const wake = loop.wake;
  const resize = () => {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    refresh();
    wake();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  function hit(e: { clientX: number; clientY: number }, radius = 0) {
    if (!model.root.visible) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    const cast = (dx: number, dy: number) => {
      pointer.set(
        ((e.clientX + dx - rect.left) / rect.width) * 2 - 1,
        (-(e.clientY + dy - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObject(model.root, true);
    };
    return resolvePickNear(cast, radius);
  }
  function down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button === 2) {
      rightDragStart = [e.clientX, e.clientY];
      rightGestureMoved = false;
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'touch') activeTouches.add(e.pointerId);
    if (activeTouches.size > 1) {
      gestureMoved = true;
      return;
    }
    dragStart = [e.clientX, e.clientY];
    gestureMoved = false;
    activePointer = e.pointerId;
    colorsDirty = true;
    hovered = null;
    callbacks.hover(null, 0, 0, false);
  }
  function up(e: PointerEvent) {
    activeTouches.delete(e.pointerId);
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    if (
      gestureMoved ||
      activeTouches.size > 0 ||
      e.button !== 0 ||
      pointerMoved(e, dragStart)
    )
      return;
    const p = hit(e, e.pointerType === 'touch' ? TOUCH_AIM : MOUSE_AIM);
    callbacks.select(
      p ? { concept: p.concept, instance: p.instance } : null,
      tapIntent(e.pointerType, p, state.selection),
    );
    wake();
  }
  function move(e: PointerEvent) {
    if (
      e.pointerType === 'mouse' &&
      (e.buttons & 2) !== 0 &&
      pointerMoved(e, rightDragStart)
    )
      rightGestureMoved = true;
    if (activePointer === e.pointerId && pointerMoved(e, dragStart))
      gestureMoved = true;
    pointerPosition = { clientX: e.clientX, clientY: e.clientY };
    if (e.buttons || e.pointerType === 'touch') return;
    hoverPending = true;
    wake();
  }
  function inspect(e: MouseEvent) {
    e.preventDefault();
    if (rightGestureMoved) {
      rightGestureMoved = false;
      return;
    }
    const p = hit(e, MOUSE_AIM);
    callbacks.select(
      p ? { concept: p.concept, instance: p.instance } : null,
      'inspect',
    );
    wake();
  }
  function updateHover(e: { clientX: number; clientY: number }) {
    const p = hit(e, MOUSE_AIM);
    if (hovered !== p) colorsDirty = true;
    hovered = p;
    renderer.domElement.style.cursor = p ? 'pointer' : 'grab';
    callbacks.hover(
      p
        ? byId[p.concept].shortName +
            (model.pieces.filter((x) => x.concept === p.concept).length > 1
              ? ' ' + String(p.instance + 1).padStart(2, '0')
              : '')
        : null,
      e.clientX,
      e.clientY,
      !!p && !!openLevel(p.concept),
    );
  }
  function leave() {
    colorsDirty = true;
    hoverPending = false;
    hovered = null;
    pointerPosition = null;
    activePointer = null;
    activeTouches.clear();
    callbacks.hover(null, 0, 0, false);
    wake();
  }
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('pointercancel', leave);
  canvas.addEventListener('contextmenu', inspect);
  refresh();
  resize();
  return {
    update(next: ExplorerState) {
      hovered = null;
      callbacks.hover(null, 0, 0, false);
      const arriving = dive?.phase === 'out' && next.level !== state.level;
      // Search or Reset can cancel a dive without replacing the current model.
      // Incoming ramps belong to a completed navigation and must keep running.
      if (dive?.phase === 'out' && !arriving && !next.diveInto) dive = null;
      if (next.diveRevision !== state.diveRevision && next.diveInto)
        dive = { concept: next.diveInto, t: 0, phase: 'out' };
      // A new scale, or the same tower with another card or supply in it.
      if (modelKey(next) !== modelKey(state)) {
        cancelAcceleration();
        scene.remove(model.root);
        const parked = shelf.exchange(modelKey(next), modelKey(state), model);
        model = parked ?? buildModel(next.level, next.build);
        poses = new ModelPoseCache(model, next.level);
        cancelAcceleration = scheduleRaycastAcceleration(model.root);
        collectAnimations();
        // Different pieces, so the cached packing belongs to another model. A
        // fresh build would otherwise keep every part at an inventory position
        // of zero, in a heap at the origin, and a parked one would keep the
        // shelves it was packed for at whatever size the window was then.
        layoutSignature = '';
        scene.add(model.root);
        if (!parked) revealWhenCompiled(model.root);
        amount = next.explode / 100;
        hovered = null;
        // Arrive close in, so the deeper scale opens out of the part you
        // clicked rather than appearing from nowhere at a new distance.
        dive = arriving
          ? { concept: next.diveInto ?? '', t: 0, phase: 'in' }
          : null;
      }
      const cameraChange =
        next.explode !== state.explode ||
        next.level !== state.level ||
        next.cameraRevision !== state.cameraRevision ||
        next.focusRevision !== state.focusRevision ||
        next.isolated !== state.isolated;
      state = next;
      powerRoutes = visiblePowerRoutes(state);
      const priorAuto = autoCamera;
      refresh();
      autoCamera = cameraChange || priorAuto;
      wake();
    },
    dispose() {
      loop.dispose();
      observer.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('pointercancel', leave);
      canvas.removeEventListener('contextmenu', inspect);
      disposeModel();
      shelf.dispose();
      selectedBox.geometry.dispose();
      (selectedBox.material as T.Material).dispose();
      hoverBox.geometry.dispose();
      (hoverBox.material as T.Material).dispose();
      runtime.dispose();
    },
  };
}
