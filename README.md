# Duelo de gráficos

Un juego 1 contra 1, contra un bot o contra otra persona online: aparece un gráfico y hay que escribir su ecuación.
Cada uno tiene 3, 4 o 5 vidas. Si uno le saca mucha ventaja al otro en precisión, el otro pierde una vida; si están parejos, nadie pierde. El margen se achica con las rondas.

Antes de empezar se elige:

- qué tipos de funciones aparecen: lineal, cuadrática, módulo, raíz cuadrada, asíntotas (racionales), exponencial, logaritmo, seno y coseno, cúbica;
- rondas de cálculo: te dan f(x) y escribís su derivada, su inversa o una primitiva (la constante no cuenta);
- el nivel del bot: fácil, medio, difícil o imposible;
- las vidas y el tiempo por ronda.

Mientras escribís, la ecuación se dibuja con fracciones, raíces y potencias de verdad. El botón de fracción arma `(…)/(…)` y Tab pasa del numerador al denominador. Abajo hay una calculadora de raíces: le escribís una función o una ecuación (`x² − 5x + 6`, `2^x = 8`) y marca los ceros en el gráfico.

Se escribe como en la calculadora: `2|x - 3| + 1`, `sqrt(x+4) - 2`, `2/(x-1) + 3`, `2^(x-1)`, `ln(x+2)`, `3sin(2x)`.

## Battle royale

Varios jugadores en un plano con obstáculos. Cada ronda todos escriben una función a la vez y eligen para qué lado tirar: el disparo sale de su posición siguiendo la forma de la curva y se frena en obstáculos, bordes y asíntotas. Si toca a alguien, le saca una vida; gana el último en pie. Se juega contra bots (que simulan sus disparos para apuntar) o en una sala con hasta 5 amigos, completando con bots.

## Si se corta o recargás

La partida no se pierde. Contra el bot y en práctica se guarda en la pestaña, y al recargar volvés a la misma ronda, con el mismo reloj y lo que tenías escrito. En el online, si se corta la conexión, el que queda espera un minuto y el otro vuelve a entrar solo. En el battle royale se te guarda el lugar.

## Perfil

Nombre (arranca uno al azar), foto, nivel, logros, estadísticas y tiempos del modo práctica. Se guarda en el navegador.

## Online

Elegís "Online", tocás "Crear sala" y le mandás el link (o el código de 5 letras) a tu rival. El que crea la sala elige funciones, vidas y tiempo, y la partida arranca cuando entra el otro. Los dos navegadores se conectan directo con [PeerJS](https://peerjs.com) (WebRTC); no hace falta servidor propio, así que anda en cualquier hosting estático como Vercel. En algunas redes muy cerradas (corporativas, algunos datos móviles) WebRTC puede no conectar.

## Correrlo

Es HTML, CSS y JavaScript sin build (PeerJS se carga de unpkg solo en el modo online). Para jugar en local:

```
python3 -m http.server
```

y abrir http://localhost:8000.
