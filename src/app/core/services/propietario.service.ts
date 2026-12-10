import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApartamentoPropietario, InquilinoPropietario, PersonaBusqueda } from '../models/propietario.model';

interface Paginated<T> { results: T[]; }

@Injectable({ providedIn: 'root' })
export class PropietarioService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  misApartamentos(docPropietario: string): Observable<ApartamentoPropietario[]> {
    const params = new HttpParams().set('doc_propietario', docPropietario);
    return this.http.get<ApartamentoPropietario[] | Paginated<ApartamentoPropietario>>(`${this.base}/infraestructura/apartamentos/`, { params })
      .pipe(map((r) => Array.isArray(r) ? r : (r.results ?? [])));
  }

  apartamento(id: number): Observable<ApartamentoPropietario> {
    return this.http.get<ApartamentoPropietario>(`${this.base}/infraestructura/apartamentos/${id}/`);
  }

  buscarPersona(numDocumento: string): Observable<PersonaBusqueda> {
    const params = new HttpParams().set('num_documento', numDocumento.trim());
    return this.http.get<PersonaBusqueda>(`${this.base}/infraestructura/propietario/buscar-persona/`, { params });
  }

  asignarResidente(numDocumento: string, idApartamento: number): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${this.base}/infraestructura/propietario/asignar-residente/`, {
      num_documento: numDocumento.trim(),
      id_apartamento: idApartamento,
    });
  }

  desasignarResidente(numDocumento: string, idApartamento: number): Observable<void> {
    return this.http.post<void>(`${this.base}/infraestructura/propietario/desasignar-residente/`, {
      num_documento: numDocumento.trim(),
      id_apartamento: idApartamento,
    });
  }

  misInquilinos(): Observable<InquilinoPropietario[]> {
    return this.http.get<InquilinoPropietario[] | Paginated<InquilinoPropietario>>(`${this.base}/infraestructura/propietario/inquilinos/`)
      .pipe(map((r) => Array.isArray(r) ? r : (r.results ?? [])));
  }
}
