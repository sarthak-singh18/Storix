export type Policy = { n: number; w: number; r: number };
export type StorageNode = {
  id: string;
  endpoint: string;
  state: string;
  heartbeat: string | null;
  latency: number;
  capacity: number;
  usedBytes: number;
  failures: number;
  removed: boolean;
};
export type Replica = {
  objectId: string;
  version: number;
  nodeId: string;
  state: string;
  hintTarget: string | null;
  verifiedAt: string | null;
};
export type ObjectMetadata = {
  id: string;
  version: number;
  name: string;
  contentType: string;
  size: number;
  checksum: string;
  createdAt: string;
  deleted: boolean;
};
export type StorageObject = {
  metadata: ObjectMetadata;
  replicas: Replica[];
  owners: string[];
  health: string;
  healthyReplicas: number;
};
export type ClusterEvent = {
  id: string;
  timestamp: string;
  severity: string;
  component: string;
  nodeId: string | null;
  objectId: string | null;
  type: string;
  description: string;
  bytes: number;
};
export type Ring = {
  virtualNodesPerNode: number;
  positions: { hash: string; position: number; nodeId: string }[];
  owners: string[];
  keyHash: string;
};
export type Maintenance = {
  running: boolean;
  lastRun: string;
  total: number;
  processed: number;
  fullyReplicated: number;
  corruptionEvents: number;
  repairEvents: number;
};
export type Overview = {
  clusterId: string;
  serverTime: string;
  uptimeSeconds: number;
  status: string;
  capacity: number;
  usedBytes: number;
  availableBytes: number;
  logicalBytes: number;
  totalObjects: number;
  activeNodes: number;
  offlineNodes: number;
  totalNodes: number;
  replicationHealth: number;
  policy: Policy;
  nodes: StorageNode[];
  events: ClusterEvent[];
  activity: {
    timestamp: string;
    uploads: number;
    downloads: number;
    writes: number;
    reads: number;
  }[];
  uploads: number;
  downloads: number;
  repairs: number;
  pendingHints: number;
};
export type Session = {
  authenticated: boolean;
  username: string;
  role: string;
  csrfToken: string;
  localDevelopment?: boolean;
};
