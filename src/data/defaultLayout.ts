import type { OfficeLayout } from '../types';

/**
 * Default office layout — a single room with desks, plants, and basic furniture.
 * Tile grid is 20x16. Each tile is 64x32 pixels in isometric projection.
 */
export const defaultLayout: OfficeLayout = {
  id: 'default',
  name: 'Startup Office',
  totalCols: 20,
  totalRows: 16,
  rooms: [
    {
      id: 'main',
      name: 'Main Office',
      offsetCol: 0,
      offsetRow: 0,
      widthTiles: 14,
      heightTiles: 12,
      floorColor: '#2a1f14',
      wallColor: '#3d2b1a',
      furniture: [
        // Row of desks
        { id: 'desk-1', type: 'desk', position: { col: 2, row: 3 }, width: 2, height: 1, walkable: false, seatPosition: { col: 2, row: 4 }, spriteKey: 'desk', rotation: 0 },
        { id: 'desk-2', type: 'desk', position: { col: 5, row: 3 }, width: 2, height: 1, walkable: false, seatPosition: { col: 5, row: 4 }, spriteKey: 'desk', rotation: 0 },
        { id: 'desk-3', type: 'desk', position: { col: 8, row: 3 }, width: 2, height: 1, walkable: false, seatPosition: { col: 8, row: 4 }, spriteKey: 'desk', rotation: 0 },
        // Second row of desks
        { id: 'desk-4', type: 'desk', position: { col: 2, row: 7 }, width: 2, height: 1, walkable: false, seatPosition: { col: 2, row: 8 }, spriteKey: 'desk', rotation: 0 },
        { id: 'desk-5', type: 'desk', position: { col: 5, row: 7 }, width: 2, height: 1, walkable: false, seatPosition: { col: 5, row: 8 }, spriteKey: 'desk', rotation: 0 },
        { id: 'desk-6', type: 'desk', position: { col: 8, row: 7 }, width: 2, height: 1, walkable: false, seatPosition: { col: 8, row: 8 }, spriteKey: 'desk', rotation: 0 },
        // Chairs (at seat positions)
        { id: 'chair-1', type: 'chair', position: { col: 2, row: 4 }, width: 1, height: 1, walkable: true, spriteKey: 'chair', rotation: 0 },
        { id: 'chair-2', type: 'chair', position: { col: 5, row: 4 }, width: 1, height: 1, walkable: true, spriteKey: 'chair', rotation: 0 },
        { id: 'chair-3', type: 'chair', position: { col: 8, row: 4 }, width: 1, height: 1, walkable: true, spriteKey: 'chair', rotation: 0 },
        { id: 'chair-4', type: 'chair', position: { col: 2, row: 8 }, width: 1, height: 1, walkable: true, spriteKey: 'chair', rotation: 0 },
        { id: 'chair-5', type: 'chair', position: { col: 5, row: 8 }, width: 1, height: 1, walkable: true, spriteKey: 'chair', rotation: 0 },
        { id: 'chair-6', type: 'chair', position: { col: 8, row: 8 }, width: 1, height: 1, walkable: true, spriteKey: 'chair', rotation: 0 },
        // Plants
        { id: 'plant-1', type: 'plant', position: { col: 0, row: 0 }, width: 1, height: 1, walkable: false, spriteKey: 'plant', rotation: 0 },
        { id: 'plant-2', type: 'plant', position: { col: 13, row: 0 }, width: 1, height: 1, walkable: false, spriteKey: 'plant', rotation: 0 },
        { id: 'plant-3', type: 'plant', position: { col: 0, row: 11 }, width: 1, height: 1, walkable: false, spriteKey: 'plant', rotation: 0 },
        // Whiteboard
        { id: 'whiteboard-1', type: 'whiteboard', position: { col: 11, row: 1 }, width: 2, height: 1, walkable: false, spriteKey: 'whiteboard', rotation: 0 },
        // Bookshelf along wall
        { id: 'bookshelf-1', type: 'bookshelf', position: { col: 1, row: 0 }, width: 3, height: 1, walkable: false, spriteKey: 'bookshelf', rotation: 0 },
        { id: 'bookshelf-2', type: 'bookshelf', position: { col: 5, row: 0 }, width: 3, height: 1, walkable: false, spriteKey: 'bookshelf', rotation: 0 },
      ],
      walkabilityGrid: Array.from({ length: 12 }, (_, row) =>
        Array.from({ length: 14 }, (_, col) => {
          // Mark furniture positions as non-walkable
          if (row === 0) return false; // wall / bookshelves
          if (row === 3 && col >= 2 && col <= 9) return false; // desk row 1
          if (row === 7 && col >= 2 && col <= 9) return false; // desk row 2
          if (row === 1 && col >= 11 && col <= 12) return false; // whiteboard
          return true;
        })
      ),
    },
    {
      id: 'break-room',
      name: 'Break Room',
      offsetCol: 14,
      offsetRow: 0,
      widthTiles: 6,
      heightTiles: 7,
      floorColor: '#f5f0e8',
      wallColor: '#d4cfc7',
      furniture: [
        { id: 'vending-1', type: 'vending_machine', position: { col: 4, row: 0 }, width: 1, height: 1, walkable: false, spriteKey: 'vending_machine', rotation: 0 },
        { id: 'couch-1', type: 'couch', position: { col: 1, row: 3 }, width: 2, height: 1, walkable: false, seatPosition: { col: 1, row: 4 }, spriteKey: 'couch', rotation: 0 },
        { id: 'table-1', type: 'table', position: { col: 1, row: 5 }, width: 2, height: 1, walkable: false, spriteKey: 'table', rotation: 0 },
      ],
      walkabilityGrid: Array.from({ length: 7 }, (_, row) =>
        Array.from({ length: 6 }, (_, col) => {
          if (row === 0) return false;
          if (row === 0 && col === 4) return false;
          if (row === 3 && col >= 1 && col <= 2) return false;
          if (row === 5 && col >= 1 && col <= 2) return false;
          return true;
        })
      ),
    },
    {
      id: 'manager-office',
      name: "Manager's Office",
      offsetCol: 14,
      offsetRow: 8,
      widthTiles: 6,
      heightTiles: 8,
      floorColor: '#1a3a5c',
      wallColor: '#0f2940',
      furniture: [
        { id: 'mgr-desk', type: 'desk', position: { col: 2, row: 2 }, width: 2, height: 1, walkable: false, seatPosition: { col: 2, row: 3 }, spriteKey: 'desk', rotation: 0 },
        { id: 'mgr-chair', type: 'chair', position: { col: 2, row: 3 }, width: 1, height: 1, walkable: true, spriteKey: 'chair', rotation: 0 },
        { id: 'mgr-bookshelf', type: 'bookshelf', position: { col: 0, row: 0 }, width: 3, height: 1, walkable: false, spriteKey: 'bookshelf', rotation: 0 },
        { id: 'mgr-plant', type: 'plant', position: { col: 5, row: 0 }, width: 1, height: 1, walkable: false, spriteKey: 'plant', rotation: 0 },
        { id: 'mgr-plant-2', type: 'plant', position: { col: 5, row: 7 }, width: 1, height: 1, walkable: false, spriteKey: 'plant', rotation: 0 },
      ],
      walkabilityGrid: Array.from({ length: 8 }, (_, row) =>
        Array.from({ length: 6 }, (_, col) => {
          if (row === 0) return false;
          if (row === 2 && col >= 2 && col <= 3) return false;
          if (col === 5 && (row === 0 || row === 7)) return false;
          return true;
        })
      ),
    },
  ],
};

/** List of available desk seat positions for agent assignment */
export function getAvailableSeats(layout: OfficeLayout): { roomId: string; furnitureId: string; position: { col: number; row: number } }[] {
  const seats: { roomId: string; furnitureId: string; position: { col: number; row: number } }[] = [];
  for (const room of layout.rooms) {
    for (const f of room.furniture) {
      if (f.seatPosition && (f.type === 'desk' || f.type === 'couch')) {
        seats.push({
          roomId: room.id,
          furnitureId: f.id,
          position: {
            col: room.offsetCol + f.seatPosition.col,
            row: room.offsetRow + f.seatPosition.row,
          },
        });
      }
    }
  }
  return seats;
}
