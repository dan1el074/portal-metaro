import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { OrderDateItem, OrderDateJob } from '../interface/order-date-change.interface';

@Injectable({ providedIn: 'root' })
export class OrderDateChangeService {
  private readonly api = environment.apiUrl + '/api/pcp/order-date-change';

  constructor(private http: HttpClient) {}

  findByLotNumber(lotNumber: string): Observable<OrderDateItem[]> {
    return this.http.get<OrderDateItem[]>(this.api, { params: new HttpParams().set('lotNumber', lotNumber) });
  }

  startJob(lotNumber: string, orderIds: number[], days: number): Observable<OrderDateJob> {
    return this.http.post<OrderDateJob>(`${this.api}/jobs`, { lotNumber: Number(lotNumber), orderIds, days });
  }

  getJob(jobId: string): Observable<OrderDateJob> {
    return this.http.get<OrderDateJob>(`${this.api}/jobs/${jobId}`);
  }

  getActiveJob(): Observable<OrderDateJob | null> {
    return this.http.get<OrderDateJob | null>(`${this.api}/jobs/active`);
  }

  closeProgress(jobId: string): Observable<OrderDateJob> {
    return this.http.post<OrderDateJob>(`${this.api}/jobs/${jobId}/close-progress`, {});
  }

  acknowledge(jobId: string): Observable<void> {
    return this.http.post<void>(`${this.api}/jobs/${jobId}/acknowledge`, {});
  }
}
