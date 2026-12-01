/*
 * Level data. Each column is [bottom, top] in inches (1 ice block = 1 in).
 * A column with bottom > 0 leaves a notch under the shape.
 * The correct answer (perimeter) is computed from the shape by ICR.Outline, never typed by hand.
 * ropes = the three coils offered (one of them must equal the perimeter).
 */
window.ICR = window.ICR || {};

ICR.LEVELS = [
  { id: 1, cols: [[0, 1], [0, 1], [0, 2], [0, 2], [0, 3], [0, 3]], ropes: [15, 18, 22], idea: 'staircase' },
  /* U shape from the reference (1 block = 4 units): 5 wide, 3 tall, 3 x 2 cut-out underneath */
  { id: 2, cols: [[0, 3], [2, 3], [2, 3], [2, 3], [0, 3]], ropes: [16, 20, 24], idea: 'U shape' },
  /* zigzag from the reference, kept to 4 blocks tall so blocks stay level-1 size */
  { id: 3, cols: [[0, 2], [0, 2], [0, 3], [1, 3], [1, 3], [1, 4], [1, 4]], ropes: [18, 22, 26], idea: 'zigzag' }
];
