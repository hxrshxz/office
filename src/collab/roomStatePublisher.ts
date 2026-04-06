import type { OfficeEvent } from '../types.js';
import type { CollabRoomSnapshot, RoomClient } from './types.js';

export class RoomStatePublisher {
  constructor(
    private readonly roomClient: RoomClient,
    private readonly getSnapshot: () => CollabRoomSnapshot,
  ) {}

  async publishSnapshot(): Promise<void> {
    await this.roomClient.publishSnapshot(this.getSnapshot());
  }

  async publishEvent(event: OfficeEvent): Promise<void> {
    await this.roomClient.publishEvent(event);
  }
}
