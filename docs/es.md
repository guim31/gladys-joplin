# Joplin

Sus notas y tareas de [Joplin](https://joplinapp.org) en Gladys: tareas abiertas y atrasadas por libreta, el próximo vencimiento, un recordatorio cuando vence una tarea, notas y tareas creadas desde escenas y un widget del panel para marcarlas.

La integración usa la **API Data** de Joplin (su servicio «Web Clipper»), en su red local. Lee los títulos de las notas y las fechas de las tareas, **nunca el contenido de una nota**, y solo escribe lo que pide una escena o el widget.

Probada con el cliente de terminal de Joplin 3.7.1; la aplicación de escritorio ofrece el mismo servicio. Sus comentarios son bienvenidos.

## Requisitos previos

- Joplin, **en marcha**: la aplicación de escritorio (Windows, macOS, Linux) o el cliente de terminal en un servidor (`joplin server start`). Con Joplin cerrado, Gladys no ve nada.
- El servicio Web Clipper activado: en Joplin, **Herramientas → Opciones → Web Clipper → Activar el servicio Web Clipper**. El token está en **Opciones avanzadas**, en la misma página. En el cliente de terminal, `joplin config api.token` lo muestra.
- Joplin **solo escucha en su propio ordenador** (`127.0.0.1:41184`). Para que Gladys lo alcance, ejecute en ese ordenador un reenvío de puerto, que abre el puerto 41185 a la red y pasa las peticiones a Joplin:
  - Linux o macOS: `socat TCP-LISTEN:41185,fork,reuseaddr TCP:127.0.0.1:41184`
  - Windows (símbolo del sistema como administrador): `netsh interface portproxy add v4tov4 listenport=41185 listenaddress=0.0.0.0 connectport=41184 connectaddress=127.0.0.1`, y luego permita el puerto 41185 en el cortafuegos.
  - Si Gladys funciona en el mismo ordenador que Joplin, el reenvío sigue siendo necesario: la integración funciona en su propio contenedor.
- El token da acceso completo a sus notas: abra el reenvío solo a su red local, nunca a Internet.

## Configuración

En Gladys, **Integraciones → Joplin → Configuración**:

- **Dirección de Joplin**: el ordenador donde funciona Joplin y el puerto del reenvío, p. ej. `192.168.1.50:41185`. Sin puerto, se usa 41184. Una dirección `https://` detrás de un proxy inverso también funciona.
- **Token del Web Clipper**: copiado desde Joplin.
- **Libretas seguidas**: un dispositivo por libreta, sublibretas incluidas. Títulos o rutas separados por comas, p. ej. `Casa, Trabajo/Proyectos`. Vacío: todas las libretas de primer nivel. 20 como máximo.
- **Leer Joplin cada**: 5, 15 (por defecto), 30 o 60 minutos. Los recordatorios no esperan a una lectura.
- **Idioma de nombres y mensajes**: francés por defecto.

**Probar la conexión** lee Joplin enseguida e indica el número de notas y libretas, y las libretas seguidas no encontradas.

## Dispositivos

Abra **Descubrir** y añada los dispositivos que desee:

- **Joplin**: _Notas_ (número de notas y tareas) y _Última nota modificada_ (su título).
- Un dispositivo por libreta seguida: _Tareas abiertas_, _Tareas atrasadas_ (vencimiento pasado) y _Próximo vencimiento_ (fecha y título de la próxima tarea que vence).

Los contadores siguen cada lectura, y el número de tareas atrasadas cambia a la hora del vencimiento. Los nombres de las funciones se fijan al añadir un dispositivo: cambie el idioma antes.

## Widget del panel

**Tareas de Joplin** muestra dos fichas (abiertas, atrasadas), las tareas abiertas más urgentes (atrasadas en rojo, luego por vencimiento) y un botón **marcar** para cada una de las cuatro primeras. Ajustes: un dispositivo de libreta (vacío: todas las tareas), ocultar los contadores, ocultar los botones. Un botón no hace nada si la tarea cambió en Joplin mientras tanto.

## Disparadores de escena

**Vencimiento de una tarea de Joplin**: llega el vencimiento (alarma) de una tarea abierta. La integración se despierta a la hora indicada, vuelve a leer la tarea (terminada o movida: sin recordatorio) y luego dispara. Filtro: un dispositivo de libreta (vacío: todas); una tarea de una sublibreta seguida lleva el dispositivo de esa sublibreta. Variables: título de la tarea, libreta, vencimiento (`2026-12-24 18:00`), id. de la nota.

Una tarea creada o movida menos de una lectura antes de su vencimiento se anuncia en la lectura siguiente. Un recordatorio que Joplin o Gladys no puede recibir se reintenta durante seis horas y luego se descarta. Los vencimientos ya pasados al instalar la integración no se anuncian.

## Acciones de escena

- **Crear una nota o tarea de Joplin**: título, cuerpo (Markdown, opcional), libreta (título o ruta; vacío: elección de Joplin), _Tarea_, vencimiento (`2026-12-24 18:00`, `24/12/2026 18:00`, `2026-12-24` para las 9:00, o `18:00` para hoy o mañana) o vence en N minutos. Un vencimiento la convierte en tarea. Salidas: id. de la nota, título, libreta.
- **Marcar una tarea de Joplin**: la tarea abierta con este título (salvo mayúsculas), en una libreta o en todas; la más urgente si varias lo comparten. Salidas: id. de la nota, título, libreta.

Un fallo (libreta desconocida, vencimiento no entendido, tarea no encontrada, Joplin que no responde) se muestra en rojo, con su motivo.

## Ejemplos de escenas

- La lavadora termina: crear la tarea «Tender la ropa» con vencimiento en 15 minutos.
- **Vencimiento de una tarea de Joplin** en la libreta _Casa_: anunciar el título de la tarea en el altavoz.
- El sensor del cubo de basura lo ve fuera: marcar la tarea «Sacar la basura».

## Solución de problemas

- _Joplin no responde_: ¿está Joplin en marcha, el servicio Web Clipper activo, el reenvío iniciado y el puerto abierto en el cortafuegos? Desde otro ordenador, `http://<dirección>:41185/ping` debe responder `JoplinClipperServer`.
- _Joplin rechazó el token_: cópielo de nuevo (Opciones → Web Clipper → Opciones avanzadas).
- _Esta dirección no responde como Joplin_: el puerto lleva a otro servicio.
- Falta una libreta: compruebe su título con **Probar la conexión**; una ruta se escribe `Padre/Hija`.
- Registros: **Integraciones → Joplin → Registros**; `LOG_LEVEL=debug` para más detalle.

## Límites

- Joplin debe estar en marcha para que Gladys lo vea: una aplicación de escritorio cerrada da «Joplin no responde».
- El contenido de las notas nunca se lee; etiquetas, adjuntos y Joplin Cloud no se usan.
- Cada lectura lista todas las notas (solo títulos y fechas, 100 por petición): con decenas de miles de notas, elija un intervalo más largo.
- Un solo perfil de Joplin por instalación.
- Sin relación con Joplin ni con sus autores.
