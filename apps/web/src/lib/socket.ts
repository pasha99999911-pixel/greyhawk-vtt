import { io, type Socket } from 'socket.io-client';
import type { QueryClient } from '@tanstack/react-query';

let socketInstance: Socket | null = null;
let boundQueryClient: QueryClient | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      path: '/socket.io',
      withCredentials: true,
      autoConnect: false,
      transports: ['websocket', 'polling']
    });
  }
  return socketInstance;
}

export function initSocketListeners(queryClient: QueryClient): Socket {
  const socket = getSocket();

  if (boundQueryClient !== queryClient) {
    boundQueryClient = queryClient;
    socket.off('world:updated');
    socket.off('map:updated');
    socket.off('combat:updated');
    socket.off('dice:rolled');
    socket.off('sheet:updated');
    socket.off('sheet:deleted');
    socket.off('compendium:updated');
    socket.off('lore:updated');
    socket.off('party:updated');
    socket.off('dm-notes:updated');
    socket.off('plot:updated');

    socket.on('world:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['world'] });
    });

    socket.on('map:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['map'] });
    });

    socket.on('combat:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['combat'] });
    });

    socket.on('dice:rolled', () => {
      void queryClient.invalidateQueries({ queryKey: ['combat'] });
      void queryClient.invalidateQueries({ queryKey: ['dice'] });
    });

    socket.on('sheet:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['sheets'] });
    });

    socket.on('sheet:deleted', () => {
      void queryClient.invalidateQueries({ queryKey: ['sheets'] });
    });

    socket.on('compendium:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['compendium'] });
    });

    socket.on('lore:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['lore'] });
    });

    socket.on('party:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['party'] });
    });

    socket.on('dm-notes:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['dm-notes'] });
    });

    socket.on('plot:updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['plot'] });
    });
  }

  if (!socket.connected) {
    socket.connect();
  }

  return socket;
}

export function reconnectSocket(): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.disconnect();
  }
  socket.connect();
}
