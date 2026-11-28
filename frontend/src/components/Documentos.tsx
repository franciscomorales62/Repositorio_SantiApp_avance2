import { useEffect, useState, type FormEvent } from 'react'
import './Usuarios.css'

type Empresa = { id: number; razon_social: string; activa: boolean }
type Contexto = { empresas: Empresa[]; empresa_fija: number | null }
type Carpeta = { id: number; nombre: string }
type Departamento = { id: number; nombre: string; carpetas: Carpeta[] }
type Edicion = { departamento: Departamento; carpeta?: Carpeta }

async function consultar<T>(ruta: string, token: string, opciones: RequestInit = {}): Promise<T> {
  const respuesta = await fetch(ruta, {
    ...opciones,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(opciones.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  if (respuesta.status === 401) throw new Error('La sesión expiró. Vuelve a iniciar sesión.')
  if (respuesta.status === 403) throw new Error('Tu cuenta no tiene acceso a esta sección.')
  if (respuesta.status === 404) throw new Error('La empresa, departamento o carpeta no está disponible.')
  if (respuesta.status === 204) return undefined as T
  if (respuesta.status === 409) {
    const datos = await respuesta.json().catch(() => null)
    throw new Error(datos?.detail ?? 'La carpeta ya no se puede eliminar.')
  }
  if (respuesta.status === 400) {
    const datos = await respuesta.json().catch(() => null)
    for (const campo of ['nombre', 'hasta', 'detail', 'non_field_errors']) {
      const valor = datos?.[campo]

      if (typeof valor === 'string' && valor.trim()) {
        throw new Error(valor)
      }

      if (Array.isArray(valor)) {
        const mensajes = valor.filter(
          (mensaje): mensaje is string => typeof mensaje === 'string'
        )
        if (mensajes.length) {
          throw new Error(mensajes.join(' '))
        }
      }
    }
  }
  if (!respuesta.ok) throw new Error('No se pudo completar la operación (HTTP ' + respuesta.status + ').')
  return respuesta.json()
}

function describirError(err: unknown) {
  if (err instanceof TypeError) return 'No se pudo conectar con SantiApp.'
  return err instanceof Error ? err.message : 'No se pudo completar la operación.'
}

export default function Documentos({ token }: { token: string }) {
  const [contexto, setContexto] = useState<Contexto | null>(null)
  const [empresaId, setEmpresaId] = useState<number | null>(null)
  const [departamentos, setDepartamentos] = useState<Departamento[]>([])
  const [revision, setRevision] = useState(0)
  const [cargandoEmpresas, setCargandoEmpresas] = useState(true)
  const [cargandoDepartamentos, setCargandoDepartamentos] = useState(false)
  const [errorEmpresas, setErrorEmpresas] = useState('')
  const [errorDepartamentos, setErrorDepartamentos] = useState('')
  const [edicion, setEdicion] = useState<Edicion | null>(null)
  const [carpetaAbierta, setCarpetaAbierta] = useState<number | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [errorCambio, setErrorCambio] = useState('')
  const [mensaje, setMensaje] = useState('')

  useEffect(() => {
    const controlador = new AbortController()
    setCargandoEmpresas(true)
    setErrorEmpresas('')
    void consultar<Contexto>('/api/usuarios/contexto/', token, { signal: controlador.signal })
      .then((datos) => {
        if (controlador.signal.aborted) return
        setContexto(datos)
        const primera = datos.empresa_fija ?? datos.empresas.find((empresa) => empresa.activa)?.id
          ?? datos.empresas[0]?.id ?? null
        setEmpresaId((anterior) => datos.empresas.some((empresa) => empresa.id === anterior)
          ? anterior : primera)
      })
      .catch((err: unknown) => {
        if (controlador.signal.aborted) return
        setContexto(null)
        setEmpresaId(null)
        setErrorEmpresas(describirError(err))
      })
      .finally(() => { if (!controlador.signal.aborted) setCargandoEmpresas(false) })
    return () => controlador.abort()
  }, [token, revision])

  useEffect(() => {
    if (empresaId === null) return
    const controlador = new AbortController()
    setCargandoDepartamentos(true)
    setDepartamentos([])
    setErrorDepartamentos('')
    void consultar<Departamento[]>('/api/empresas/' + empresaId + '/departamentos/', token,
      { signal: controlador.signal })
      .then((datos) => {
        if (!controlador.signal.aborted) setDepartamentos(datos)
      })
      .catch((err: unknown) => {
        if (!controlador.signal.aborted) setErrorDepartamentos(describirError(err))
      })
      .finally(() => { if (!controlador.signal.aborted) setCargandoDepartamentos(false) })
    return () => controlador.abort()
  }, [empresaId, token, revision])

  function abrirEdicion(departamento: Departamento, carpeta?: Carpeta) {
    setMensaje('')
    setErrorCambio('')
    setEdicion({ departamento, carpeta })
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (empresaId === null || !edicion || guardando) return
    const nombre = String(new FormData(evento.currentTarget).get('nombre') ?? '').trim()
    if (!nombre) {
      setErrorCambio('Ingresa un nombre para la carpeta.')
      return
    }

    const { departamento, carpeta } = edicion
    const ruta = '/api/empresas/' + empresaId + '/departamentos/' + departamento.id + '/carpetas/'
    setGuardando(true)
    setErrorCambio('')
    try {
      await consultar<Carpeta>(carpeta ? ruta + carpeta.id + '/' : ruta, token, {
        method: carpeta ? 'PATCH' : 'POST',
        body: JSON.stringify({ nombre }),
      })
      setEdicion(null)
      setMensaje(carpeta ? 'Carpeta renombrada.' : 'Carpeta creada.')
      setRevision((actual) => actual + 1)
    } catch (err: unknown) {
      setErrorCambio(describirError(err))
    } finally {
      setGuardando(false)
    }
  }

  const empresa = contexto?.empresas.find((opcion) => opcion.id === empresaId)
  const cargando = cargandoEmpresas || cargandoDepartamentos

  return (
    <section className="usuarios-modulo" aria-busy={cargando || guardando}>
      <div className="usuarios-encabezado">
        <h2>Estructura documental</h2>
        <button type="button" className="usuarios-boton" disabled={cargando || guardando}
          onClick={() => {
            setEdicion(null)
            setMensaje('')
            setRevision((actual) => actual + 1)
          }}>Actualizar</button>
      </div>

      {cargando && <p role="status">Cargando estructura documental…</p>}
      {mensaje && <p role="status" className="usuarios-confirmacion">{mensaje}</p>}
      {errorEmpresas && <p role="alert" className="usuarios-error">{errorEmpresas}</p>}
      {errorDepartamentos && !cargandoEmpresas && <p role="alert" className="usuarios-error">{errorDepartamentos}</p>}
      {contexto && !contexto.empresas.length && <p>Aún no hay empresas registradas.</p>}
      {!!contexto?.empresas.length && (
        contexto.empresa_fija !== null ? <p>Empresa: {empresa?.razon_social}</p> : (
          <div className="usuarios-formulario usuarios-formulario-gestion">
            <form>
              <label>
                Empresa cliente
                <select value={empresaId ?? ''} disabled={guardando}
                  onChange={(evento) => {
                    setEdicion(null)
                    setMensaje('')
                    setErrorDepartamentos('')
                    setDepartamentos([])
                    setCarpetaAbierta(null)
                    setEmpresaId(Number(evento.target.value))
                  }}>
                  {contexto.empresas.map((opcion) => (
                    <option key={opcion.id} value={opcion.id}>
                      {opcion.razon_social}{opcion.activa ? '' : ' (inactiva)'}
                    </option>
                  ))}
                </select>
              </label>
            </form>
          </div>
        )
      )}

      {edicion && (
        <form className="usuarios-formulario usuarios-formulario-gestion" onSubmit={guardar}>
          <h3>{edicion.carpeta ? 'Renombrar carpeta' : 'Nueva carpeta'} · {edicion.departamento.nombre}</h3>
          <fieldset disabled={guardando}>
            <label>Nombre de la carpeta
              <input name="nombre" maxLength={120} required defaultValue={edicion.carpeta?.nombre ?? ''} />
            </label>
          </fieldset>
          {errorCambio && <p role="alert" className="usuarios-error">{errorCambio}</p>}
          <div className="usuarios-acciones-fila">
            <button className="usuarios-boton" type="submit" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar carpeta'}
            </button>
            <button className="usuarios-boton" type="button" disabled={guardando}
              onClick={() => setEdicion(null)}>Cancelar</button>
          </div>
        </form>
      )}

      {!cargando && !errorDepartamentos && departamentos.map((departamento) => (
        <section key={departamento.id} className="usuarios-formulario-gestion"
          aria-labelledby={'departamento-' + departamento.id}>
          <div className="usuarios-encabezado">
            <h3 id={'departamento-' + departamento.id}>{departamento.nombre}</h3>
            <button className="usuarios-boton" type="button" disabled={Boolean(edicion)}
              aria-label={'Nueva carpeta en ' + departamento.nombre}
              onClick={() => abrirEdicion(departamento)}>Nueva carpeta</button>
          </div>
          {departamento.carpetas.length ? (
            <ul>
              {departamento.carpetas.map((carpeta) => (
                <li key={carpeta.id}>
                  {carpeta.nombre}{' '}
                  <button className="usuarios-boton" type="button"
                    aria-expanded={carpetaAbierta === carpeta.id}
                    aria-controls={carpetaAbierta === carpeta.id ? 'contenido-carpeta-' + carpeta.id : undefined}
                    onClick={() => setCarpetaAbierta((actual) => actual === carpeta.id ? null : carpeta.id)}>
                    {carpetaAbierta === carpeta.id ? 'Cerrar carpeta' : 'Abrir carpeta'}
                  </button>{' '}
                  <button className="usuarios-boton" type="button" disabled={Boolean(edicion)}
                    aria-label={'Renombrar carpeta ' + carpeta.nombre}
                    onClick={() => abrirEdicion(departamento, carpeta)}>Renombrar</button>
                  {carpetaAbierta === carpeta.id && empresaId !== null && (
                    <ContenidoCarpeta key={carpeta.id} carpeta={carpeta} token={token}
                      ruta={'/api/empresas/' + empresaId + '/departamentos/' + departamento.id
                        + '/carpetas/' + carpeta.id + '/'}
                      edicionAbierta={Boolean(edicion)}
                      alEliminar={() => {
                        setCarpetaAbierta(null)
                        setMensaje('Carpeta eliminada.')
                        setRevision((actual) => actual + 1)
                      }} />
                  )}
                </li>
              ))}
            </ul>
          ) : <p>Aún no hay carpetas en este departamento.</p>}
        </section>
      ))}
    </section>
  )
}


type Documento = {
  id: number
  nombre: string
  tipo: string
  fecha_documento: string
}

function ContenidoCarpeta({ carpeta, ruta, token, edicionAbierta, alEliminar }: {
  carpeta: Carpeta
  ruta: string
  token: string
  edicionAbierta: boolean
  alEliminar: () => void
}) {
  const [resultados, setResultados] = useState<Documento[]>([])
  const [consulta, setConsulta] = useState('')
  const [revision, setRevision] = useState(0)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [eliminando, setEliminando] = useState(false)
  const [errorEliminar, setErrorEliminar] = useState('')

  useEffect(() => {
    const control = new AbortController()
    setCargando(true)
    setError('')
    const destino = ruta + 'documentos/' + (consulta ? '?' + consulta : '')
    void consultar<Documento[]>(destino, token, { signal: control.signal })
      .then((datos) => {
        if (!control.signal.aborted) setResultados(datos)
      })
      .catch((err: unknown) => {
        if (!control.signal.aborted) {
          setResultados([])
          setError(describirError(err))
        }
      })
      .finally(() => { if (!control.signal.aborted) setCargando(false) })
    return () => control.abort()
  }, [ruta, token, consulta, revision])

  function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const formulario = new FormData(evento.currentTarget)
    const parametros = new URLSearchParams()
    for (const campo of ['nombre', 'tipo', 'desde', 'hasta']) {
      const valor = String(formulario.get(campo) ?? '').trim()
      if (valor) parametros.set(campo, valor)
    }
    setCargando(true)
    setConsulta(parametros.toString())
    setRevision((actual) => actual + 1)
  }

  async function eliminar() {
    if (eliminando || !confirmando || edicionAbierta) return
    setEliminando(true)
    setErrorEliminar('')
    try {
      await consultar<void>(ruta, token, { method: 'DELETE' })
      alEliminar()
    } catch (err: unknown) {
      setErrorEliminar(err instanceof TypeError
        ? 'No se pudo confirmar la eliminación. Actualiza el listado antes de reintentar.'
        : describirError(err))
      setConfirmando(false)
    } finally {
      setEliminando(false)
    }
  }

  return (
    <section id={'contenido-carpeta-' + carpeta.id}
      className="usuarios-formulario usuarios-formulario-gestion"
      aria-labelledby={'titulo-carpeta-' + carpeta.id} aria-busy={cargando || eliminando}>
      <h4 id={'titulo-carpeta-' + carpeta.id}>Documentos de {carpeta.nombre}</h4>
      <form className="usuarios-formulario-gestion" onSubmit={buscar}
        onReset={() => {
          setCargando(true)
          setConsulta('')
          setRevision((actual) => actual + 1)
        }}>
        <fieldset disabled={eliminando}>
          <label>Nombre<input name="nombre" maxLength={180} /></label>
          <label>Tipo<input name="tipo" maxLength={100} /></label>
          <label>Desde<input name="desde" type="date" /></label>
          <label>Hasta<input name="hasta" type="date" /></label>
        </fieldset>
        <div className="usuarios-acciones-fila">
          <button type="submit" className="usuarios-boton" disabled={cargando || eliminando}>Buscar</button>
          <button type="reset" className="usuarios-boton" disabled={eliminando}>Limpiar filtros</button>
        </div>
      </form>

      {cargando && <p role="status">Cargando documentos…</p>}
      {error && <p className="usuarios-error" role="alert">{error}</p>}
      {!cargando && !error && (
        resultados.length ? (
          <div className="usuarios-tabla-gestion">
            <table className="usuarios-tabla">
              <thead><tr><th scope="col">Nombre</th><th scope="col">Tipo</th><th scope="col">Fecha</th></tr></thead>
              <tbody>
                {resultados.map((documento) => (
                  <tr key={documento.id}>
                    <td>{documento.nombre}</td><td>{documento.tipo}</td><td>{documento.fecha_documento}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p>{consulta ? 'No hay documentos que coincidan con la búsqueda.' : 'Esta carpeta no tiene documentos.'}</p>
      )}

      {confirmando ? (
        <div>
          <p>¿Eliminar la carpeta «{carpeta.nombre}»? Solo se puede eliminar si está vacía.</p>
          <div className="usuarios-acciones-fila">
            <button className="usuarios-boton" type="button" disabled={eliminando || edicionAbierta}
              onClick={() => void eliminar()}>{eliminando ? 'Eliminando…' : 'Confirmar eliminación'}</button>
            <button className="usuarios-boton" type="button" disabled={eliminando}
              onClick={() => setConfirmando(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <button className="usuarios-boton" type="button" disabled={edicionAbierta}
          onClick={() => { setErrorEliminar(''); setConfirmando(true) }}>Eliminar carpeta</button>
      )}
      {errorEliminar && <p className="usuarios-error" role="alert">{errorEliminar}</p>}
    </section>
  )
}
