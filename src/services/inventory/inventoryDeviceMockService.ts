/**
 * Device / IMEI Entity & History Mock Service
 * Laghari Communication Management System
 */

import { InventoryDevice, DeviceHistoryEvent, DeviceStockStatus } from '../../types/inventory';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const DEVICES_STORAGE_KEY = 'lc_store_devices';
const DEVICE_HISTORY_STORAGE_KEY = 'lc_store_device_history';

class InventoryDeviceMockService {
  private devices: InventoryDevice[] = loadPersistedData<InventoryDevice[]>(
    DEVICES_STORAGE_KEY,
    []
  );
  private historyEvents: DeviceHistoryEvent[] = loadPersistedData<DeviceHistoryEvent[]>(
    DEVICE_HISTORY_STORAGE_KEY,
    []
  );

  _hydrateForTests(seedDevices: InventoryDevice[], seedHistory: DeviceHistoryEvent[]): void {
    this.devices = seedDevices.map((d) => ({ ...d }));
    this.historyEvents = seedHistory.map((h) => ({ ...h }));
    this.listeners.forEach((l) => l());
  }

  private listeners: (() => void)[] = [];

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(DEVICES_STORAGE_KEY, this.devices);
    savePersistedData(DEVICE_HISTORY_STORAGE_KEY, this.historyEvents);
    this.listeners.forEach((l) => l());
  }

  getAllDevices(): InventoryDevice[] {
    return [...this.devices];
  }

  getDevicesByProductAndBranch(
    productId: string,
    branchId: string,
    onlyAvailable = true
  ): InventoryDevice[] {
    return this.devices.filter((d) => {
      const matchProduct = d.productId === productId;
      const matchBranch = branchId === 'ALL' ? true : d.branchId === branchId;
      const matchStatus = onlyAvailable ? d.stockStatus === 'AVAILABLE' : true;
      return matchProduct && matchBranch && matchStatus;
    });
  }

  getDeviceById(id: string): InventoryDevice | undefined {
    return this.devices.find((d) => d.id === id);
  }

  getDeviceByImei(imei: string): InventoryDevice | undefined {
    const clean = imei.trim();
    return this.devices.find(
      (d) => d.imei1 === clean || (d.imei2 && d.imei2 === clean)
    );
  }

  getDeviceByImeiOrSerial(code: string): InventoryDevice | undefined {
    const clean = (code || '').trim();
    if (!clean) return undefined;
    const lower = clean.toLowerCase();
    return this.devices.find(
      (d) =>
        d.imei1 === clean ||
        (d.imei2 && d.imei2 === clean) ||
        (d.serialNumber && d.serialNumber.toLowerCase() === lower)
    );
  }

  isImeiRegistered(imei: string, excludeDeviceId?: string): boolean {
    const clean = imei.trim();
    if (!clean) return false;
    return this.devices.some(
      (d) =>
        (!excludeDeviceId || d.id !== excludeDeviceId) &&
        (d.imei1 === clean || (d.imei2 && d.imei2 === clean))
    );
  }

  isSerialRegistered(serial: string, excludeDeviceId?: string): boolean {
    const clean = serial.trim().toLowerCase();
    if (!clean) return false;
    return this.devices.some(
      (d) =>
        (!excludeDeviceId || d.id !== excludeDeviceId) &&
        d.serialNumber &&
        d.serialNumber.toLowerCase() === clean
    );
  }

  registerDevice(
    deviceData: Omit<InventoryDevice, 'id' | 'createdAt'>,
    userId = 'Super Admin'
  ): InventoryDevice {
    // 1. Strict IMEI Uniqueness Check
    if (this.isImeiRegistered(deviceData.imei1)) {
      throw new Error(`This IMEI (${deviceData.imei1}) is already registered in inventory.`);
    }
    if (deviceData.imei2 && this.isImeiRegistered(deviceData.imei2)) {
      throw new Error(`This IMEI 2 (${deviceData.imei2}) is already registered in inventory.`);
    }
    if (deviceData.serialNumber && this.isSerialRegistered(deviceData.serialNumber)) {
      throw new Error(`This Serial Number (${deviceData.serialNumber}) is already registered.`);
    }

    const newDevice: InventoryDevice = {
      ...deviceData,
      id: `dev-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
    };

    this.devices.push(newDevice);

    // Record lifecycle event
    this.historyEvents.push({
      id: `evt-${Date.now().toString(36)}`,
      deviceId: newDevice.id,
      imei1: newDevice.imei1,
      branchId: newDevice.branchId,
      eventType: deviceData.sourceType || 'ENTRY',
      reference: deviceData.sourceReference || 'N/A',
      notes: deviceData.notes || 'Registered into inventory',
      timestamp: new Date().toISOString(),
      userId,
    });

    this.notify();
    return newDevice;
  }

  updateDeviceStatus(
    deviceId: string,
    newStatus: DeviceStockStatus,
    eventType: string,
    reference: string,
    notes?: string,
    userId = 'Admin',
    targetBranchId?: string
  ): boolean {
    const device = this.devices.find((d) => d.id === deviceId);
    if (!device) return false;

    device.stockStatus = newStatus;
    if (targetBranchId) {
      device.branchId = targetBranchId;
    }

    this.historyEvents.push({
      id: `evt-${Date.now().toString(36)}`,
      deviceId: device.id,
      imei1: device.imei1,
      branchId: device.branchId,
      eventType,
      reference,
      notes: notes || `Status updated to ${newStatus}`,
      timestamp: new Date().toISOString(),
      userId,
    });

    this.notify();
    return true;
  }

  getDeviceHistory(deviceId: string): DeviceHistoryEvent[] {
    return this.historyEvents
      .filter((e) => e.deviceId === deviceId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  attachStockInMovement(deviceId: string, stockInMovementId: string): void {
    const device = this.devices.find((d) => d.id === deviceId);
    if (device) {
      device.stockInMovementId = stockInMovementId;
    }
  }
}

export const inventoryDeviceMockService = new InventoryDeviceMockService();
