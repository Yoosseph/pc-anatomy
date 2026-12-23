import * as T from 'three';

/** Expansion slot spacing, in millimetres. */
export const SLOT_PITCH_MM = 20.32;
/**
 * The first slot's centre above the card's board, in millimetres. A slot
 * opening is not centred on the board standing in it: nearly all of it is on
 * the component side.
 */
export const SLOT_OFFSET_MM = 4.5;

/** A bracket's length, a little over the 112 mm opening it covers. */
export const BRACKET_MM = 120;
/**
 * The middle of a bracket, across the card, given where its PCIe edge
 * connector is. The slot fixes the connector and the case fixes the opening, so
 * the distance between the two is the same for every card.
 */
export const bracketCentre = (edge: number) => edge - 55;

const VENT = { width: 3.2, height: 11.5, pitch: 6.4 };

/**
 * The steel plate that closes one or more expansion slots.
 *
 * A graphics card's bracket and a blank slot cover are the same part: one flat
 * sheet, stamped with vents, and on a card with openings for its display
 * sockets. Both come from here, so the plate on the card and the covers below
 * it line up with the same openings in the case.
 *
 * Millimetres in, multiplied by `scale`. The sheet lies in Y and Z with its
 * thickness along X, and Y = 0 is the card's board.
 */
export function slotPlate({
  scale,
  length,
  slots,
  z = 0,
  sockets = [],
  material,
}: {
  scale: number;
  /** Across the slot, along Z. */
  length: number;
  slots: number;
  /** Its middle, along Z. */
  z?: number;
  /** Display sockets as [z, y, width, height]. They take the first slot. */
  sockets?: readonly (readonly [number, number, number, number])[];
  material: T.Material;
}) {
  const rect = <P extends T.Path>(
    path: P,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    path.moveTo((x - w / 2) * scale, (y - h / 2) * scale);
    path.lineTo((x + w / 2) * scale, (y - h / 2) * scale);
    path.lineTo((x + w / 2) * scale, (y + h / 2) * scale);
    path.lineTo((x - w / 2) * scale, (y + h / 2) * scale);
    path.closePath();
    return path;
  };
  const height = slots * SLOT_PITCH_MM - 1.2;
  const sheet = rect(
    new T.Shape(),
    z,
    SLOT_OFFSET_MM + ((slots - 1) * SLOT_PITCH_MM) / 2,
    length,
    height,
  );
  for (const [z, y, w, h] of sockets)
    sheet.holes.push(rect(new T.Path(), z, y, w, h));
  const vents = Math.floor((length - 14) / VENT.pitch);
  for (let row = sockets.length ? 1 : 0; row < slots; row++)
    for (let i = 0; i < vents; i++)
      sheet.holes.push(
        rect(
          new T.Path(),
          z + (i - (vents - 1) / 2) * VENT.pitch,
          SLOT_OFFSET_MM + row * SLOT_PITCH_MM,
          VENT.width,
          VENT.height,
        ),
      );
  const thickness = 1.2 * scale;
  const geometry = new T.ExtrudeGeometry(sheet, {
    depth: thickness,
    bevelEnabled: false,
  });
  geometry.translate(0, 0, -thickness / 2);
  geometry.rotateY(-Math.PI / 2);
  return new T.Mesh(geometry, material);
}

/** The openings a row of display sockets needs, centred on `z`. */
export const socketOpenings = (
  count: number,
  pitch: number,
  y: number,
  z = 0,
) =>
  Array.from(
    { length: count },
    (_, i) => [z + (i - (count - 1) / 2) * pitch, y, 17.4, 6.6] as const,
  );
