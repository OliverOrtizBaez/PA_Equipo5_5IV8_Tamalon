(function () {
  'use strict';

  const token = () => localStorage.getItem('token');
  const estado = document.getElementById('panel-status');
  const listaConversaciones = document.getElementById('conversation-list');
  const listaCatalogos = document.getElementById('catalog-list');
  const productosPorId = new Map();
  const limiteConversaciones = 20;
  const secciones = {
    messages: { id: 'section-messages', titulo: 'Bandeja de entrada' },
    statistics: { id: 'section-statistics', titulo: 'Estadísticas de tu negocio' },
    catalogs: { id: 'section-catalogs', titulo: 'Administrar catálogos' },
  };
  let vendedor;
  let sesionWebSocket;
  let seccionActual = 'messages';
  let paginaConversaciones = 1;
  let totalConversaciones = 0;
  let conversacionActual = null;
  let cargandoConversaciones = false;
  let conversacionesPendientes = false;
  let cargandoMensajes = false;
  let mensajesPendientes = false;
  let categorias = [];
  let estadisticasActuales = null;

  class ErrorApi extends Error {
    constructor(mensaje, status) {
      super(mensaje);
      this.status = status;
    }
  }

  async function api(url, opciones = {}) {
    const headers = { Authorization: `Bearer ${token()}`, ...(opciones.headers || {}) };
    if (opciones.body !== undefined) headers['Content-Type'] = 'application/json';
    const respuesta = await fetch(url, { ...opciones, headers });
    const texto = respuesta.status === 204 ? '' : await respuesta.text();
    let datos = {};
    if (texto) {
      try { datos = JSON.parse(texto); } catch (_) { throw new Error('El servidor devolvió una respuesta no válida.'); }
    }
    if (!respuesta.ok) throw new ErrorApi(datos.mensaje || 'No se pudo completar la solicitud.', respuesta.status);
    return datos;
  }

  function aviso(mensaje, error = false) {
    estado.textContent = mensaje || '';
    estado.classList.toggle('error', error);
  }

  function escapar(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, (caracter) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[caracter]);
  }

  function fechaCorta(valor) {
    if (!valor) return '';
    const fecha = new Date(valor);
    return Number.isNaN(fecha.getTime()) ? '' : new Intl.DateTimeFormat('es-MX', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    }).format(fecha);
  }

  function ordenarMensajesPorFecha(mensajes) {
    return [...mensajes].sort((a, b) => {
      const fechaA = Date.parse(a.fecha);
      const fechaB = Date.parse(b.fecha);
      if (Number.isFinite(fechaA) && Number.isFinite(fechaB) && fechaA !== fechaB) {
        return fechaA - fechaB;
      }
      const idA = BigInt(a.id_mensaje);
      const idB = BigInt(b.id_mensaje);
      return idA < idB ? -1 : idA > idB ? 1 : 0;
    });
  }

  function cambiarSeccion(nombre) {
    aviso('');
    seccionActual = nombre;
    document.querySelectorAll('.seller-nav-button').forEach((boton) => {
      boton.classList.toggle('active', boton.dataset.section === nombre);
    });
    document.querySelectorAll('.seller-section').forEach((seccion) => {
      seccion.classList.toggle('active', seccion.id === secciones[nombre].id);
    });
    document.getElementById('page-title').textContent = secciones[nombre].titulo;
    if (nombre === 'messages') cargarConversaciones().catch((error) => aviso(error.message, true));
    if (nombre === 'statistics') cargarEstadisticas().catch((error) => aviso(error.message, true));
    if (nombre === 'catalogs') cargarCatalogos().catch((error) => aviso(error.message, true));
  }

  async function cargarAcceso() {
    if (!token()) {
      window.location.replace('/html/vendedor-login.html');
      return false;
    }
    try {
      const datos = await api('/api/panel-vendedor/acceso');
      vendedor = datos.vendedor;
      document.getElementById('seller-name').textContent = vendedor.nombre_completo;
      document.getElementById('seller-type').textContent = vendedor.tipo_vendedor || 'Vendedor';
      return true;
    } catch (error) {
      if (error.status === 401) {
        localStorage.removeItem('token');
        window.location.replace('/html/vendedor-login.html');
        return false;
      }
      if (error.status === 403) {
        window.location.replace('/html/vendedor-login.html?requiere=premium');
        return false;
      }
      aviso(error.message, true);
      return false;
    }
  }

  function actualizarContadorNoLeidos(total) {
    const badge = document.getElementById('unread-count');
    badge.textContent = String(total);
    badge.hidden = total < 1;
  }

  async function cargarConversaciones() {
    if (cargandoConversaciones) {
      conversacionesPendientes = true;
      return;
    }
    cargandoConversaciones = true;
    try {
      const [datos, noLeidos] = await Promise.all([
        api(`/api/chat/conversaciones?pagina=${paginaConversaciones}&limite=${limiteConversaciones}`),
        api('/api/chat/no-leidos'),
      ]);
      totalConversaciones = datos.total;
      actualizarContadorNoLeidos(noLeidos.total);
      document.getElementById('conversation-page').textContent =
        `${paginaConversaciones} / ${Math.max(1, Math.ceil(totalConversaciones / limiteConversaciones))}`;
      document.getElementById('previous-conversations').disabled = paginaConversaciones <= 1;
      document.getElementById('next-conversations').disabled =
        paginaConversaciones * limiteConversaciones >= totalConversaciones;
      if (!datos.conversaciones.length) {
        listaConversaciones.innerHTML = '<p class="empty-state">Todavía no tienes conversaciones con mensajes.</p>';
        return;
      }
      listaConversaciones.innerHTML = datos.conversaciones.map((conversacion) => {
        const ultimo = conversacion.ultimo_mensaje || {};
        const prefijo = ultimo.es_mio ? 'Tú: ' : '';
        return `<button type="button" class="conversation-item${conversacion.id_conversacion === conversacionActual ? ' active' : ''}" data-conversation-id="${conversacion.id_conversacion}">
          <span class="conversation-item-title"><span>${escapar(conversacion.contraparte.nombre_completo)}</span>
          ${conversacion.no_leidos ? `<span class="conversation-unread">${conversacion.no_leidos} nuevo(s)</span>` : ''}</span>
          <span class="conversation-preview">${escapar(prefijo + (ultimo.texto || ''))}</span>
          <span class="conversation-meta">${escapar(fechaCorta(ultimo.fecha))}</span>
        </button>`;
      }).join('');
      if (conversacionActual !== null &&
          !datos.conversaciones.some((item) => item.id_conversacion === conversacionActual)) {
        conversacionActual = null;
        document.getElementById('chat-placeholder').hidden = false;
        document.getElementById('chat-content').hidden = true;
      }
    } finally {
      cargandoConversaciones = false;
      if (conversacionesPendientes) {
        conversacionesPendientes = false;
        setTimeout(() => cargarConversaciones().catch((error) => aviso(error.message, true)), 0);
      }
    }
  }

  async function seleccionarConversacion(id, nombre) {
    conversacionActual = id;
    document.getElementById('chat-client-name').textContent = nombre;
    document.getElementById('chat-placeholder').hidden = true;
    document.getElementById('chat-content').hidden = false;
    await cargarConversaciones();
    await cargarMensajes();
  }

  async function cargarMensajes() {
    if (conversacionActual === null) return;
    if (cargandoMensajes) {
      mensajesPendientes = true;
      return;
    }
    cargandoMensajes = true;
    try {
      const datos = await api(`/api/chat/conversaciones/${conversacionActual}/mensajes?limite=50`);
      const lista = document.getElementById('message-list');
      const mensajes = ordenarMensajesPorFecha(datos.mensajes);
      if (!mensajes.length) {
        lista.innerHTML = '<p class="empty-state">Aún no hay mensajes.</p>';
      } else {
        lista.innerHTML = mensajes.map((mensaje) => `<article class="message-bubble${mensaje.es_mio ? ' mine' : ''}">
          ${escapar(mensaje.texto)}<time class="message-time">${escapar(fechaCorta(mensaje.fecha))}</time>
        </article>`).join('');
        lista.scrollTop = lista.scrollHeight;
      }
      if (seccionActual === 'messages') {
        const { total } = await api('/api/chat/no-leidos');
        actualizarContadorNoLeidos(total);
      }
    } finally {
      cargandoMensajes = false;
      if (mensajesPendientes) {
        mensajesPendientes = false;
        setTimeout(() => cargarMensajes().catch((error) => aviso(error.message, true)), 0);
      }
    }
  }

  function actualizarPorMensaje(mensaje) {
    if (mensaje.type !== 'chat_message') return;
    cargarConversaciones().catch((error) => aviso(error.message, true));
    if (Number(mensaje.id_conversacion) === conversacionActual) {
      cargarMensajes().catch((error) => aviso(error.message, true));
    }
  }

  function fechaLocal(fecha) {
    return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
  }

  function establecerRangoInicial() {
    const hasta = new Date();
    const desde = new Date(hasta);
    desde.setDate(desde.getDate() - 6);
    document.getElementById('statistics-from').value = fechaLocal(desde);
    document.getElementById('statistics-to').value = fechaLocal(hasta);
  }

  function dibujarGraficas(datos) {
    dibujarBarras(
      document.getElementById('chart-hours'),
      datos.recorrido.por_dia.map((dia) => dia.fecha),
      datos.recorrido.por_dia.map((dia) => dia.horas),
      '#6B4E35',
      'h'
    );
    dibujarBarras(
      document.getElementById('chart-km'),
      datos.recorrido.por_dia.map((dia) => dia.fecha),
      datos.recorrido.por_dia.map((dia) => dia.km),
      '#C7B299',
      ' km'
    );
    dibujarBarras(
      document.getElementById('chart-hours-visits'),
      datos.visitas.por_hora.map((_, hora) => `${String(hora).padStart(2, '0')}:00`),
      datos.visitas.por_hora,
      '#6B4E35'
    );
    dibujarBarras(
      document.getElementById('chart-week-visits'),
      ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
      datos.visitas.por_dia_semana,
      '#C7B299'
    );
  }

  function dibujarBarras(canvas, etiquetas, valores, color, unidad = '') {
    const rectangulo = canvas.getBoundingClientRect();
    const ancho = Math.max(280, rectangulo.width);
    const alto = 220;
    const escala = window.devicePixelRatio || 1;
    canvas.width = Math.round(ancho * escala);
    canvas.height = Math.round(alto * escala);
    const contexto = canvas.getContext('2d');
    contexto.setTransform(escala, 0, 0, escala, 0, 0);
    contexto.clearRect(0, 0, ancho, alto);
    if (!valores.length || valores.every((valor) => Number(valor) === 0)) {
      contexto.fillStyle = '#786956';
      contexto.font = '14px Roboto, sans-serif';
      contexto.textAlign = 'center';
      contexto.fillText('Sin datos en este periodo', ancho / 2, alto / 2);
      return;
    }
    const margen = { arriba: 18, abajo: 42, lado: 30 };
    const areaAncho = ancho - margen.lado * 2;
    const areaAlto = alto - margen.arriba - margen.abajo;
    const maximo = Math.max(...valores.map(Number), 1);
    const paso = areaAncho / valores.length;
    const barra = Math.max(3, Math.min(34, paso * .62));
    contexto.strokeStyle = '#E6D5BE';
    contexto.beginPath();
    contexto.moveTo(margen.lado, margen.arriba + areaAlto);
    contexto.lineTo(ancho - margen.lado, margen.arriba + areaAlto);
    contexto.stroke();
    valores.forEach((valor, indice) => {
      const altura = Math.max(1, (Number(valor) / maximo) * (areaAlto - 8));
      const x = margen.lado + paso * indice + (paso - barra) / 2;
      const y = margen.arriba + areaAlto - altura;
      contexto.fillStyle = color;
      contexto.fillRect(x, y, barra, altura);
      if (valores.length <= 10) {
        contexto.fillStyle = '#3D2B1F';
        contexto.font = '11px Roboto, sans-serif';
        contexto.textAlign = 'center';
        contexto.fillText(`${valor}${unidad}`, x + barra / 2, Math.max(12, y - 4));
      }
      if (valores.length <= 10 || indice % 2 === 0) {
        contexto.fillStyle = '#6B4E35';
        contexto.font = '10px Roboto, sans-serif';
        contexto.textAlign = 'center';
        const etiqueta = String(etiquetas[indice] || '');
        contexto.fillText(etiqueta.length > 5 ? etiqueta.slice(5) : etiqueta.slice(0, 2), x + barra / 2, alto - 16);
      }
    });
  }

  function dibujarLista(id, elementos, campoValor, sinDatos) {
    const contenedor = document.getElementById(id);
    if (!elementos.length) {
      contenedor.innerHTML = `<p class="empty-state">${escapar(sinDatos)}</p>`;
      return;
    }
    contenedor.innerHTML = elementos.map((item) => `<div class="ranked-item">
      <span>${escapar(item.nombre)}</span><strong>${escapar(item[campoValor])}</strong>
    </div>`).join('');
  }

  async function cargarEstadisticas() {
    if (!document.getElementById('statistics-from').value) establecerRangoInicial();
    const formulario = document.getElementById('statistics-filter');
    if (!formulario.reportValidity()) return;
    const desde = document.getElementById('statistics-from').value;
    const hasta = document.getElementById('statistics-to').value;
    if (desde > hasta) throw new Error('La fecha inicial debe ser anterior a la fecha final.');
    const datos = await api(`/api/estadisticas/vendedor?${new URLSearchParams({ desde, hasta })}`);
    estadisticasActuales = datos;
    document.getElementById('metric-visits').textContent = datos.visitas.total;
    document.getElementById('metric-visits-change').textContent = `${datos.visitas.previo} visitas en el periodo anterior`;
    document.getElementById('metric-favorites').textContent = datos.favoritos.total;
    document.getElementById('metric-new-favorites').textContent = `${datos.favoritos.nuevos} nuevos en el periodo`;
    document.getElementById('metric-hours').textContent = Number(datos.recorrido.horas).toLocaleString('es-MX');
    document.getElementById('metric-km').textContent = Number(datos.recorrido.km).toLocaleString('es-MX');
    dibujarGraficas(datos);
    dibujarLista('top-products', datos.top_productos.map((item) => ({
      ...item, vistas: `${item.vistas} vistas`,
    })), 'vistas', 'No hay productos vistos en este periodo.');
    dibujarLista('unseen-products', datos.sin_vistas.map((item) => ({
      ...item, estado: 'Sin vistas',
    })), 'estado', 'Todos tus productos visibles tuvieron vistas.');
  }

  async function obtenerCategorias() {
    if (categorias.length) return categorias;
    const respuesta = await api(`/api/tipos-vendedor/${vendedor.id_tipo_vendedor}/categorias`);
    categorias = respuesta.categorias;
    return categorias;
  }

  async function cargarCatalogos() {
    const datos = await api('/api/catalogos/mios');
    if (!datos.catalogos.length) {
      listaCatalogos.innerHTML = '<p class="empty-state">Todavía no tienes catálogos. Crea uno para empezar.</p>';
      return;
    }
    const coleccion = await Promise.all(datos.catalogos.map(async (catalogo) => {
      const productos = await api(`/api/catalogos/mios/${catalogo.id_catalogo}/productos`);
      return { ...catalogo, productos: productos.productos };
    }));
    productosPorId.clear();
    coleccion.forEach((catalogo) => catalogo.productos.forEach((producto) => productosPorId.set(
      String(producto.id_producto),
      { ...producto, id_catalogo: catalogo.id_catalogo }
    )));
    listaCatalogos.innerHTML = coleccion.map((catalogo) => `<article class="catalog-card" data-catalog-id="${catalogo.id_catalogo}">
      <header class="catalog-card-header">
        <form data-action="rename-catalog">
          <label class="sr-only" for="catalog-name-${catalogo.id_catalogo}">Nombre del catálogo</label>
          <input id="catalog-name-${catalogo.id_catalogo}" class="catalog-name-input" name="nombre" maxlength="50" value="${escapar(catalogo.nombre)}" required>
          <button class="button button-light button-small" type="submit">Guardar nombre</button>
        </form>
        <span class="catalog-product-count">${catalogo.total_productos} producto(s) visible(s)</span>
        <button class="button button-light button-small" type="button" data-action="toggle-catalog">${catalogo.visible ? 'Ocultar' : 'Publicar'}</button>
        <button class="button button-danger button-small" type="button" data-action="delete-catalog">Eliminar</button>
      </header>
      <div class="product-table-wrap">
        ${catalogo.productos.length ? `<table class="product-table">
          <thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>Estado</th><th>Acciones</th></tr></thead>
          <tbody>${catalogo.productos.map((producto) => `<tr>
            <td>${escapar(producto.nombre)}</td><td>${escapar(producto.categoria)}</td>
            <td>$${Number(producto.precio).toFixed(2)}</td>
            <td><span class="visibility-tag${producto.visible ? '' : ' hidden'}">${producto.visible ? 'Visible' : 'Oculto'}</span></td>
            <td><div class="product-actions">
              <button class="button button-light button-small" type="button" data-action="edit-product" data-product-id="${producto.id_producto}">Editar</button>
              <button class="button button-light button-small" type="button" data-action="toggle-product" data-product-id="${producto.id_producto}">${producto.visible ? 'Ocultar' : 'Publicar'}</button>
              <button class="button button-danger button-small" type="button" data-action="delete-product" data-product-id="${producto.id_producto}">Eliminar</button>
            </div></td>
          </tr>`).join('')}</tbody>
        </table>` : '<p class="empty-state">Este catálogo aún no tiene productos.</p>'}
      </div>
      <div class="catalog-card-header">
        <button class="button button-primary button-small" type="button" data-action="new-product">Agregar producto</button>
      </div>
    </article>`).join('');
  }

  async function abrirDialogoProducto(catalogoId, producto = null) {
    await obtenerCategorias();
    const dialogo = document.getElementById('product-dialog');
    const formulario = document.getElementById('product-form');
    const seleccion = formulario.elements.id_categoria;
    seleccion.innerHTML = categorias.map((categoria) => `<option value="${categoria.id_categoria}">${escapar(categoria.nombre)}</option>`).join('');
    document.getElementById('product-dialog-title').textContent = producto ? 'Editar producto' : 'Nuevo producto';
    document.getElementById('product-id').value = producto?.id_producto || '';
    document.getElementById('product-catalog-id').value = catalogoId;
    formulario.elements.nombre.value = producto?.nombre || '';
    formulario.elements.descripcion.value = producto?.descripcion || '';
    formulario.elements.precio.value = producto?.precio || '';
    formulario.elements.imagen.value = producto?.imagen || '';
    formulario.elements.visible.checked = producto ? producto.visible : true;
    document.getElementById('product-visibility-field').hidden = !producto;
    if (producto) seleccion.value = String(producto.id_categoria);
    document.getElementById('product-form-message').textContent = '';
    dialogo.showModal();
  }

  async function manejarAccionCatalogo(event) {
    const boton = event.target.closest('[data-action]');
    if (!boton) return;
    const tarjeta = boton.closest('[data-catalog-id]');
    if (!tarjeta) return;
    const catalogoId = tarjeta.dataset.catalogId;
    const accion = boton.dataset.action;
    if (accion === 'new-product') return abrirDialogoProducto(catalogoId);
    const producto = productosPorId.get(boton.dataset.productId);
    if (accion === 'edit-product') return abrirDialogoProducto(catalogoId, producto);
    if (accion === 'toggle-product' && producto) {
      await api(`/api/catalogos/productos/${producto.id_producto}`, {
        method: 'PUT', body: JSON.stringify({ visible: !producto.visible }),
      });
      await cargarCatalogos();
    }
    if (accion === 'delete-product' && producto && window.confirm(`¿Eliminar "${producto.nombre}"?`)) {
      await api(`/api/catalogos/productos/${producto.id_producto}`, { method: 'DELETE' });
      await cargarCatalogos();
    }
    if (accion === 'toggle-catalog') {
      const visible = boton.textContent.trim() !== 'Publicar';
      await api(`/api/catalogos/${catalogoId}`, { method: 'PUT', body: JSON.stringify({ visible: !visible }) });
      await cargarCatalogos();
    }
    if (accion === 'delete-catalog' && window.confirm('¿Eliminar este catálogo y sus productos?')) {
      await api(`/api/catalogos/${catalogoId}`, { method: 'DELETE' });
      await cargarCatalogos();
    }
  }

  async function cerrarSesion() {
    const boton = document.getElementById('logout-button');
    boton.disabled = true;
    try {
      if (token()) await api('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      aviso(`No se pudo cerrar la sesión en el servidor: ${error.message}`, true);
    } finally {
      if (sesionWebSocket) sesionWebSocket.cerrar();
      localStorage.removeItem('token');
      window.location.replace('/html/vendedor-login.html');
    }
  }

  document.querySelectorAll('.seller-nav-button').forEach((boton) => {
    boton.addEventListener('click', () => cambiarSeccion(boton.dataset.section));
  });
  document.getElementById('refresh-conversations').addEventListener('click', () => {
    cargarConversaciones().catch((error) => aviso(error.message, true));
  });
  document.getElementById('previous-conversations').addEventListener('click', () => {
    if (paginaConversaciones > 1) {
      paginaConversaciones -= 1;
      cargarConversaciones().catch((error) => aviso(error.message, true));
    }
  });
  document.getElementById('next-conversations').addEventListener('click', () => {
    if (paginaConversaciones * limiteConversaciones < totalConversaciones) {
      paginaConversaciones += 1;
      cargarConversaciones().catch((error) => aviso(error.message, true));
    }
  });
  listaConversaciones.addEventListener('click', (event) => {
    const boton = event.target.closest('[data-conversation-id]');
    if (!boton) return;
    const nombre = boton.querySelector('.conversation-item-title > span').textContent;
    seleccionarConversacion(Number(boton.dataset.conversationId), nombre)
      .catch((error) => aviso(error.message, true));
  });
  document.getElementById('message-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const formulario = event.currentTarget;
    const boton = formulario.querySelector('button[type="submit"]');
    boton.disabled = true;
    try {
      await api(`/api/chat/conversaciones/${conversacionActual}/mensajes`, {
        method: 'POST',
        body: JSON.stringify({ texto: formulario.elements.texto.value }),
      });
      formulario.reset();
      await cargarMensajes();
      await cargarConversaciones();
      aviso('Mensaje enviado.');
    } catch (error) {
      aviso(error.message, true);
    } finally {
      boton.disabled = false;
    }
  });
  document.getElementById('statistics-filter').addEventListener('submit', (event) => {
    event.preventDefault();
    cargarEstadisticas().then(() => aviso('Estadísticas actualizadas.'))
      .catch((error) => aviso(error.message, true));
  });
  document.getElementById('create-catalog-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const formulario = event.currentTarget;
    const boton = formulario.querySelector('button[type="submit"]');
    boton.disabled = true;
    try {
      await api('/api/catalogos', {
        method: 'POST',
        body: JSON.stringify({ nombre: formulario.elements.nombre.value.trim() }),
      });
      formulario.reset();
      await cargarCatalogos();
      aviso('Catálogo creado.');
    } catch (error) {
      aviso(error.message, true);
    } finally {
      boton.disabled = false;
    }
  });
  listaCatalogos.addEventListener('click', (event) => {
    manejarAccionCatalogo(event).catch((error) => aviso(error.message, true));
  });
  listaCatalogos.addEventListener('submit', async (event) => {
    const formulario = event.target.closest('[data-action="rename-catalog"]');
    if (!formulario) return;
    event.preventDefault();
    const catalogoId = formulario.closest('[data-catalog-id]').dataset.catalogId;
    try {
      await api(`/api/catalogos/${catalogoId}`, {
        method: 'PUT', body: JSON.stringify({ nombre: formulario.elements.nombre.value.trim() }),
      });
      await cargarCatalogos();
      aviso('Nombre del catálogo actualizado.');
    } catch (error) {
      aviso(error.message, true);
    }
  });
  document.getElementById('product-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const formulario = event.currentTarget;
    const boton = formulario.querySelector('button[type="submit"]');
    const idProducto = document.getElementById('product-id').value;
    const catalogoId = document.getElementById('product-catalog-id').value;
    const datos = {
      nombre: formulario.elements.nombre.value.trim(),
      descripcion: formulario.elements.descripcion.value.trim(),
      precio: formulario.elements.precio.value,
      id_categoria: Number(formulario.elements.id_categoria.value),
      imagen: formulario.elements.imagen.value.trim() || null,
      visible: formulario.elements.visible.checked,
    };
    boton.disabled = true;
    document.getElementById('product-form-message').textContent = '';
    try {
      await api(idProducto ? `/api/catalogos/productos/${idProducto}` : `/api/catalogos/${catalogoId}/productos`, {
        method: idProducto ? 'PUT' : 'POST',
        body: JSON.stringify(datos),
      });
      document.getElementById('product-dialog').close();
      await cargarCatalogos();
      aviso(idProducto ? 'Producto actualizado.' : 'Producto creado.');
    } catch (error) {
      document.getElementById('product-form-message').textContent = error.message;
    } finally {
      boton.disabled = false;
    }
  });
  document.getElementById('close-product-dialog').addEventListener('click', () => {
    document.getElementById('product-dialog').close();
  });
  document.getElementById('cancel-product-dialog').addEventListener('click', () => {
    document.getElementById('product-dialog').close();
  });
  document.getElementById('logout-button').addEventListener('click', cerrarSesion);

  (async function iniciar() {
    if (!(await cargarAcceso())) return;
    establecerRangoInicial();
    sesionWebSocket = TamalonSesion.escuchar({
      getToken: token,
      onMensaje: actualizarPorMensaje,
      onRevocada(_motivo, mensaje) {
        aviso(mensaje || 'La sesión ya no es válida.', true);
        localStorage.removeItem('token');
        window.location.replace('/html/vendedor-login.html');
      },
    });
    await cargarConversaciones().catch((error) => aviso(error.message, true));
    setInterval(() => {
      if (document.visibilityState === 'visible' && seccionActual === 'messages') {
        cargarConversaciones().catch((error) => aviso(error.message, true));
      }
    }, 30000);
    setInterval(() => {
      if (document.visibilityState === 'visible' && seccionActual === 'messages' && conversacionActual !== null) {
        cargarMensajes().catch((error) => aviso(error.message, true));
      }
    }, 30000);
  })().catch((error) => aviso(error.message, true));

  window.addEventListener('resize', () => {
    if (seccionActual === 'statistics' && estadisticasActuales) {
      dibujarGraficas(estadisticasActuales);
    }
  });
})();
