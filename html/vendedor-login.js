(function () {
  'use strict';

  const form = document.getElementById('seller-login-form');
  const message = document.getElementById('seller-login-message');
  const parametros = new URLSearchParams(window.location.search);

  if (parametros.get('requiere') === 'premium') {
    message.textContent = 'El panel está disponible únicamente para vendedores con Premium.';
  }

  async function cerrarToken(token) {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const boton = form.querySelector('button[type="submit"]');
    boton.disabled = true;
    message.textContent = '';
    try {
      const resultado = await TamalonSesion.login({
        correo: form.elements.correo.value.trim(),
        contrasena: form.elements.contrasena.value,
        zona_horaria: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (resultado.usuario?.tipo !== 'Vendedor') {
        await cerrarToken(resultado.token);
        throw new Error('El panel es exclusivo para cuentas de vendedor.');
      }
      if (!resultado.usuario.es_premium) {
        await cerrarToken(resultado.token);
        throw new Error('El panel está disponible únicamente para vendedores con Premium.');
      }
      localStorage.setItem('token', resultado.token);
      window.location.href = './panel-vendedor.html';
    } catch (error) {
      message.textContent = error.message || 'No se pudo iniciar sesión.';
    } finally {
      boton.disabled = false;
    }
  });
})();
