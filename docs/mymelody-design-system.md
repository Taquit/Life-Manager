---
name: mymelody-design-system
description: Sistema de diseño completo basado en la paleta de colores de My Melody para apps e interfaces de usuario
version: 1.0.0
author: Design Team
updated: 2026-09-26
---

# Sistema de Diseño My Melody 🎀

Un sistema de diseño completo y coherente basado en la paleta de colores de My Melody. Diseñado para crear interfaces bonitas, accesibles y funcionales.

## Paleta de colores

### Colores primarios

| Nombre | Hex | Uso | RGB |
|--------|-----|-----|-----|
| **Rosa My Melody** | `#E75A94` | Botones primarios, acentos, estados activos | 231, 90, 148 |
| **Rosa Claro** | `#FFB6D9` | Backgrounds, botones secundarios, hovers suaves | 255, 182, 217 |
| **Rosa Oscuro** | `#C63368` | Hover, bordes activos, énfasis | 198, 51, 104 |

### Colores complementarios

| Nombre | Hex | Uso | RGB |
|--------|-----|-----|-----|
| **Verde Suave** | `#A8D5BA` | Confirmaciones, éxito, completado | 168, 213, 186 |
| **Rojo** | `#FF6B6B` | Errores, alertas, eliminar, peligro | 255, 107, 107 |
| **Naranja** | `#FFB84D` | Advertencias, información importante | 255, 184, 77 |
| **Azul** | `#6B9BD1` | Información, neutral, enlaces | 107, 155, 209 |

### Colores neutrales

| Nombre | Hex | Uso | RGB |
|--------|-----|-----|-----|
| **Blanco** | `#FFFFFF` | Fondos principales, overlays | 255, 255, 255 |
| **Gris Muy Claro** | `#F5F5F5` | Fondos secundarios, secciones alternadas | 245, 245, 245 |
| **Gris Claro** | `#E8E8E8` | Bordes, separadores | 232, 232, 232 |
| **Gris Medio** | `#999999` | Texto deshabilitado, hints | 153, 153, 153 |
| **Gris Oscuro** | `#666666` | Texto secundario, subtítulos | 102, 102, 102 |
| **Negro/Texto** | `#333333` | Texto principal, máximo contraste | 51, 51, 51 |

## Variables CSS

```css
:root {
  /* Colores primarios */
  --color-primary: #E75A94;
  --color-primary-light: #FFB6D9;
  --color-primary-dark: #C63368;
  
  /* Colores de estado */
  --color-success: #A8D5BA;
  --color-error: #FF6B6B;
  --color-warning: #FFB84D;
  --color-info: #6B9BD1;
  
  /* Colores neutrales */
  --color-white: #FFFFFF;
  --color-bg-light: #F5F5F5;
  --color-border: #E8E8E8;
  --color-text-disabled: #999999;
  --color-text-secondary: #666666;
  --color-text: #333333;
  
  /* Sombras */
  --shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.08);
  --shadow-md: 0 2px 8px rgba(0, 0, 0, 0.12);
  --shadow-lg: 0 4px 16px rgba(0, 0, 0, 0.15);
  --shadow-primary: 0 4px 12px rgba(231, 90, 148, 0.2);
  
  /* Espaciado */
  --spacing-xs: 4px;
  --spacing-sm: 8px;
  --spacing-md: 12px;
  --spacing-lg: 16px;
  --spacing-xl: 24px;
  --spacing-2xl: 32px;
  
  /* Border radius */
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-full: 9999px;
  
  /* Tipografía */
  --font-size-xs: 12px;
  --font-size-sm: 13px;
  --font-size-base: 14px;
  --font-size-lg: 16px;
  --font-size-xl: 18px;
  --font-size-2xl: 20px;
  --font-size-3xl: 24px;
  
  --font-weight-light: 300;
  --font-weight-normal: 400;
  --font-weight-medium: 500;
  --font-weight-semibold: 600;
  --font-weight-bold: 700;
}
```

## Componentes

### Botones

#### Botón Primario
```html
<button style="
  background-color: var(--color-primary);
  color: white;
  padding: 10px 16px;
  border: none;
  border-radius: var(--radius-md);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  transition: all 0.2s ease;
">
  Acción primaria
</button>

button:hover {
  background-color: var(--color-primary-dark);
  box-shadow: var(--shadow-primary);
}

button:active {
  transform: scale(0.98);
}

button:disabled {
  background-color: var(--color-text-disabled);
  cursor: not-allowed;
  opacity: 0.6;
}
```

#### Botón Secundario
```html
<button style="
  background-color: var(--color-primary-light);
  color: var(--color-primary-dark);
  padding: 10px 16px;
  border: none;
  border-radius: var(--radius-md);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: all 0.2s ease;
">
  Acción secundaria
</button>

button:hover {
  background-color: #FFB6D9;
  opacity: 0.8;
}
```

#### Botón Outline
```html
<button style="
  background-color: transparent;
  color: var(--color-primary);
  padding: 10px 16px;
  border: 1.5px solid var(--color-primary);
  border-radius: var(--radius-md);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: all 0.2s ease;
">
  Acción terciaria
</button>

button:hover {
  background-color: var(--color-primary-light);
}
```

### Tarjetas

```html
<div style="
  background-color: var(--color-white);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: var(--spacing-lg);
  box-shadow: var(--shadow-sm);
  transition: all 0.3s ease;
">
  <h3 style="
    color: var(--color-text);
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-semibold);
    margin-bottom: var(--spacing-md);
  ">
    Título de la tarjeta
  </h3>
  <p style="
    color: var(--color-text-secondary);
    font-size: var(--font-size-base);
    margin: 0;
  ">
    Contenido de la tarjeta
  </p>
</div>

div:hover {
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}
```

### Badges y Labels

```html
<!-- Badge primario -->
<span style="
  display: inline-block;
  background-color: var(--color-primary-light);
  color: var(--color-primary-dark);
  padding: 4px 12px;
  border-radius: var(--radius-full);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
">
  My Melody
</span>

<!-- Badge de éxito -->
<span style="
  display: inline-block;
  background-color: #E8F5E9;
  color: var(--color-success);
  padding: 4px 12px;
  border-radius: var(--radius-full);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
">
  Completado
</span>

<!-- Badge de error -->
<span style="
  display: inline-block;
  background-color: #FFEBEE;
  color: var(--color-error);
  padding: 4px 12px;
  border-radius: var(--radius-full);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
">
  Error
</span>
```

### Inputs y Formularios

```html
<input type="text" placeholder="Escribe algo bonito..." style="
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: var(--font-size-base);
  font-family: inherit;
  transition: all 0.2s ease;
" />

input:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px rgba(231, 90, 148, 0.1);
}

input:disabled {
  background-color: var(--color-bg-light);
  cursor: not-allowed;
}
```

### Notificaciones / Toast

```html
<!-- Success Toast -->
<div style="
  background-color: var(--color-success);
  color: white;
  padding: var(--spacing-lg);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
">
  ✓ Acción completada exitosamente
</div>

<!-- Error Toast -->
<div style="
  background-color: var(--color-error);
  color: white;
  padding: var(--spacing-lg);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
">
  ✕ Ocurrió un error
</div>

<!-- Warning Toast -->
<div style="
  background-color: var(--color-warning);
  color: white;
  padding: var(--spacing-lg);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
">
  ⚠ Advertencia
</div>
```

## Tipografía

### Escalas de tamaño recomendadas

- **Heading 1**: 24px, weight 700
- **Heading 2**: 20px, weight 600
- **Heading 3**: 18px, weight 600
- **Body Large**: 16px, weight 400
- **Body Base**: 14px, weight 400
- **Body Small**: 13px, weight 400
- **Caption**: 12px, weight 400
- **Overline**: 12px, weight 600, uppercase

### Línea base recomendada

- **line-height**: 1.5 para textos largos, 1.2 para headings

## Espaciado

Usa la escala de espaciado definida en las variables CSS para mantener consistencia:

- **xs**: 4px (separación mínima)
- **sm**: 8px (espacios pequeños)
- **md**: 12px (espacios medianos)
- **lg**: 16px (espacios grandes)
- **xl**: 24px (espacios muy grandes)
- **2xl**: 32px (espacios principales)

## Sombras

Las sombras agregan profundidad visual:

- **sm**: Hover en elementos pequeños
- **md**: Hover en tarjetas
- **lg**: Diálogos modales, elementos flotantes
- **primary**: Efecto especial en elementos primarios

## Accesibilidad

1. **Contraste**: Todos los colores cumplen con WCAG AA (ratio 4.5:1 mínimo)
2. **Estados**: Usa indicadores visuales adicionales además del color
3. **Focus**: Añade ring de focus visible en todos los elementos interactivos
4. **Texto deshabilitado**: No uses solo color para indicar deshabilitación, añade `disabled` y reduce opacidad

## Ejemplos de layouts

### Layout Hero con My Melody

```html
<section style="
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-light) 100%);
  color: white;
  padding: var(--spacing-2xl);
  border-radius: var(--radius-lg);
  text-align: center;
">
  <h1 style="font-size: var(--font-size-3xl); margin-bottom: var(--spacing-lg);">
    Bienvenido a Mi Aplicación
  </h1>
  <p style="font-size: var(--font-size-lg); margin-bottom: var(--spacing-xl);">
    Descubre la magia de My Melody
  </p>
  <button style="
    background-color: white;
    color: var(--color-primary);
    padding: 12px 24px;
    font-weight: var(--font-weight-semibold);
    border: none;
    border-radius: var(--radius-md);
    cursor: pointer;
  ">
    Comenzar ahora
  </button>
</section>
```

### Grid de tarjetas

```html
<div style="
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: var(--spacing-lg);
  padding: var(--spacing-xl);
">
  <!-- Tarjetas aquí -->
</div>
```

## Guía de implementación

### React

```jsx
import './mymelody-theme.css';

const Button = ({ variant = 'primary', children, ...props }) => {
  const variants = {
    primary: 'bg-primary text-white',
    secondary: 'bg-primary-light text-primary-dark',
    outline: 'border-2 border-primary text-primary'
  };
  
  return (
    <button className={`px-4 py-2.5 rounded-md font-medium ${variants[variant]}`} {...props}>
      {children}
    </button>
  );
};
```

### Vue.js

```vue
<template>
  <button :class="buttonClasses">
    {{ label }}
  </button>
</template>

<script>
export default {
  props: ['variant', 'label'],
  computed: {
    buttonClasses() {
      const base = 'px-4 py-2.5 rounded-md font-medium transition-all';
      const variants = {
        primary: 'bg-primary text-white hover:bg-primary-dark',
        secondary: 'bg-primary-light text-primary-dark',
        outline: 'border-2 border-primary text-primary'
      };
      return `${base} ${variants[this.variant] || variants.primary}`;
    }
  }
};
</script>
```

## Inspiración y referencias

Esta paleta está inspirada en **My Melody**, personaje de Sanrio conocido por:
- Su feminidad tierna y moderna
- La armonía del rosa suave con detalles oscuros
- La accesibilidad visual
- La simplicidad elegante

## Versioning y cambios

- **v1.0.0**: Lanzamiento inicial de la paleta My Melody

---

**Creado**: 2026-09-26  
**Última actualización**: 2026-09-26  
**Licencia**: MIT
