# Duelo de gráficos

Un juego 1 contra 1 contra un bot: aparece un gráfico y hay que escribir su ecuación.
Gana la ronda el que se acerca más; la diferencia de precisión se descuenta de la vida del otro, y el daño sube con cada ronda.

Antes de empezar se elige:

- qué tipos de funciones aparecen: lineal, cuadrática, módulo, raíz cuadrada, asíntotas (racionales), exponencial, logaritmo, seno y coseno, cúbica;
- el nivel del bot: fácil, medio, difícil o imposible;
- el tiempo por ronda.

Se escribe como en la calculadora: `2|x - 3| + 1`, `sqrt(x+4) - 2`, `2/(x-1) + 3`, `2^(x-1)`, `ln(x+2)`, `3sin(2x)`.

Es HTML, CSS y JavaScript sin dependencias. Para jugar en local:

```
python3 -m http.server
```

y abrir http://localhost:8000.
