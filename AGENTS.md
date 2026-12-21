# Reglas del proyecto VORA

## Git / Deploy automático a `main`
- Siempre que se realice y verifique un cambio en este repositorio (tras validar `tsc --noEmit` / `next lint` cuando aplique), hacer `git add` únicamente de los archivos modificados/creados en la tarea, hacer `git commit` con mensaje Conventional Commits y subirlo directamente a `origin main` (`git push origin main`) sin esperar confirmación adicional.
- No incluir archivos sucios preexistentes no relacionados con la tarea.
