export interface OrderDateItem {
  orderId: number;
  orderNumber: number;
  lotNumber: number;
  quantity: number;
  initialDate: string;
  finalDate: string;
}

export interface OrderDateResult {
  orderId: number;
  finalDate: string;
}

export interface OrderDateProgress {
  item: OrderDateItem;
  status: 'pending' | 'running' | 'success' | 'error';
  message?: string;
  finalDate?: string;
}

export interface OrderDateJob {
  jobId: string;
  lotNumber: number;
  revision: number;
  completed: boolean;
  rows: OrderDateProgress[];
}
