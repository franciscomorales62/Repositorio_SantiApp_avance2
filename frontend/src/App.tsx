import { useEffect, useState } from 'react'

type EstadoAPI = {
  aplicacion: string
  estado: string
  backend: string
}

function App() {
  const [datos, setDatos] = useState<EstadoAPI | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/health/')
      .then((respuesta) => {
        if (!respuesta.ok) {
          throw new Error(`HTTP ${respuesta.status}`)
        }
        return respuesta.json()
      })
      .then(setDatos)
      .catch(() => setError('No se pudo conectar con Django'))
  }, [])

  return (
    <main style={{
      maxWidth: '700px',
      margin: '80px auto',
      padding: '30px',
      fontFamily: 'Arial, sans-serif'
    }}>
      <h1>SantiApp</h1>
      <h2>Prototipo académico</h2>

      <p>Bienvenido al sistema SantiApp.</p>

      <hr />

      <h3>Estado de conexión</h3>

      {error && <p style={{ color: 'red' }}>{error}</p>}

      {!datos && !error && <p>Conectando con el servidor...</p>}

      {datos && (
        <section>
          <p><strong>Aplicación:</strong> {datos.aplicacion}</p>
          <p><strong>Estado:</strong> {datos.estado}</p>
          <p><strong>Backend:</strong> {datos.backend}</p>
          <p style={{ color: 'green' }}>
            Conexión con Django establecida correctamente.
          </p>
        </section>
      )}
    </main>
  )
}

export default App
