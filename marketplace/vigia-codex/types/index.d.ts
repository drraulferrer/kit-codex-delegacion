export type EstadoEncargo = 'en-curso' | 'ok' | 'error'

export type Encargo = {
  id: string
  nombre: string
  modelo: string
  esfuerzo: string
  estado: EstadoEncargo
  inicio: number
  segundos: number | null
  tokens: number
  cache: number
}

export type Cuota = {
  h5: number | null
  semana: number | null
  h5Reinicio: number | null
  semanaReinicio: number | null
  leida: number
}

export type Panorama = {
  encargos: Encargo[]
  cuota: Cuota | null
  ahora: number
}
