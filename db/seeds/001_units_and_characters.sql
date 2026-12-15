-- GENERATED FILE — do not edit by hand.
-- Produced by db/seeds/generate.js from server/src/engine/braille.js
-- 44 characters across 5 units.

USE braillevision;

DELETE FROM braille_character;
DELETE FROM unit;

INSERT INTO unit (unit_code, title, sequence_no, unlock_threshold) VALUES
  ('U1', 'Letters A to J', 1, 80.00),
  ('U2', 'Letters K to T', 2, 80.00),
  ('U3', 'Letters U to Z', 3, 80.00),
  ('U4', 'Numbers', 4, 80.00),
  ('U5', 'Punctuation', 5, 80.00);

INSERT INTO braille_character
  (unit_id, letter, dot_pattern, tactile_description, audio_path, sequence_no)
VALUES
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'a', '100000', 'One raised dot: top left. Trace down the left column first, then the right.', NULL, 1),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'b', '110000', '2 raised dots: top left and middle left. Trace down the left column first, then the right.', NULL, 2),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'c', '100100', '2 raised dots: top left and top right. Trace down the left column first, then the right.', NULL, 3),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'd', '100110', '3 raised dots: top left, top right and middle right. Trace down the left column first, then the right.', NULL, 4),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'e', '100010', '2 raised dots: top left and middle right. Trace down the left column first, then the right.', NULL, 5),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'f', '110100', '3 raised dots: top left, middle left and top right. Trace down the left column first, then the right.', NULL, 6),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'g', '110110', '4 raised dots: top left, middle left, top right and middle right. Trace down the left column first, then the right.', NULL, 7),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'h', '110010', '3 raised dots: top left, middle left and middle right. Trace down the left column first, then the right.', NULL, 8),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'i', '010100', '2 raised dots: middle left and top right. Trace down the left column first, then the right.', NULL, 9),
  ((SELECT unit_id FROM unit WHERE unit_code='U1'), 'j', '010110', '3 raised dots: middle left, top right and middle right. Trace down the left column first, then the right.', NULL, 10),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 'k', '101000', '2 raised dots: top left and bottom left. Trace down the left column first, then the right.', NULL, 11),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 'l', '111000', '3 raised dots: top left, middle left and bottom left. Trace down the left column first, then the right.', NULL, 12),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 'm', '101100', '3 raised dots: top left, bottom left and top right. Trace down the left column first, then the right.', NULL, 13),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 'n', '101110', '4 raised dots: top left, bottom left, top right and middle right. Trace down the left column first, then the right.', NULL, 14),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 'o', '101010', '3 raised dots: top left, bottom left and middle right. Trace down the left column first, then the right.', NULL, 15),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 'p', '111100', '4 raised dots: top left, middle left, bottom left and top right. Trace down the left column first, then the right.', NULL, 16),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 'q', '111110', '5 raised dots: top left, middle left, bottom left, top right and middle right. Trace down the left column first, then the right.', NULL, 17),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 'r', '111010', '4 raised dots: top left, middle left, bottom left and middle right. Trace down the left column first, then the right.', NULL, 18),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 's', '011100', '3 raised dots: middle left, bottom left and top right. Trace down the left column first, then the right.', NULL, 19),
  ((SELECT unit_id FROM unit WHERE unit_code='U2'), 't', '011110', '4 raised dots: middle left, bottom left, top right and middle right. Trace down the left column first, then the right.', NULL, 20),
  ((SELECT unit_id FROM unit WHERE unit_code='U3'), 'u', '101001', '3 raised dots: top left, bottom left and bottom right. Trace down the left column first, then the right.', NULL, 21),
  ((SELECT unit_id FROM unit WHERE unit_code='U3'), 'v', '111001', '4 raised dots: top left, middle left, bottom left and bottom right. Trace down the left column first, then the right.', NULL, 22),
  ((SELECT unit_id FROM unit WHERE unit_code='U3'), 'w', '010111', '4 raised dots: middle left, top right, middle right and bottom right. Trace down the left column first, then the right.', NULL, 23),
  ((SELECT unit_id FROM unit WHERE unit_code='U3'), 'x', '101101', '4 raised dots: top left, bottom left, top right and bottom right. Trace down the left column first, then the right.', NULL, 24),
  ((SELECT unit_id FROM unit WHERE unit_code='U3'), 'y', '101111', '5 raised dots: top left, bottom left, top right, middle right and bottom right. Trace down the left column first, then the right.', NULL, 25),
  ((SELECT unit_id FROM unit WHERE unit_code='U3'), 'z', '101011', '4 raised dots: top left, bottom left, middle right and bottom right. Trace down the left column first, then the right.', NULL, 26),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '0', '010110', '3 raised dots: middle left, top right and middle right. Trace down the left column first, then the right.', NULL, 1),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '1', '100000', 'One raised dot: top left. Trace down the left column first, then the right.', NULL, 2),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '2', '110000', '2 raised dots: top left and middle left. Trace down the left column first, then the right.', NULL, 3),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '3', '100100', '2 raised dots: top left and top right. Trace down the left column first, then the right.', NULL, 4),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '4', '100110', '3 raised dots: top left, top right and middle right. Trace down the left column first, then the right.', NULL, 5),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '5', '100010', '2 raised dots: top left and middle right. Trace down the left column first, then the right.', NULL, 6),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '6', '110100', '3 raised dots: top left, middle left and top right. Trace down the left column first, then the right.', NULL, 7),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '7', '110110', '4 raised dots: top left, middle left, top right and middle right. Trace down the left column first, then the right.', NULL, 8),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '8', '110010', '3 raised dots: top left, middle left and middle right. Trace down the left column first, then the right.', NULL, 9),
  ((SELECT unit_id FROM unit WHERE unit_code='U4'), '9', '010100', '2 raised dots: middle left and top right. Trace down the left column first, then the right.', NULL, 10),
  ((SELECT unit_id FROM unit WHERE unit_code='U5'), ',', '010000', 'One raised dot: middle left. Trace down the left column first, then the right.', NULL, 1),
  ((SELECT unit_id FROM unit WHERE unit_code='U5'), ';', '011000', '2 raised dots: middle left and bottom left. Trace down the left column first, then the right.', NULL, 2),
  ((SELECT unit_id FROM unit WHERE unit_code='U5'), ':', '010010', '2 raised dots: middle left and middle right. Trace down the left column first, then the right.', NULL, 3),
  ((SELECT unit_id FROM unit WHERE unit_code='U5'), '.', '010011', '3 raised dots: middle left, middle right and bottom right. Trace down the left column first, then the right.', NULL, 4),
  ((SELECT unit_id FROM unit WHERE unit_code='U5'), '!', '011010', '3 raised dots: middle left, bottom left and middle right. Trace down the left column first, then the right.', NULL, 5),
  ((SELECT unit_id FROM unit WHERE unit_code='U5'), '''', '001000', 'One raised dot: bottom left. Trace down the left column first, then the right.', NULL, 6),
  ((SELECT unit_id FROM unit WHERE unit_code='U5'), '-', '001001', '2 raised dots: bottom left and bottom right. Trace down the left column first, then the right.', NULL, 7),
  ((SELECT unit_id FROM unit WHERE unit_code='U5'), '?', '011001', '3 raised dots: middle left, bottom left and bottom right. Trace down the left column first, then the right.', NULL, 8);
