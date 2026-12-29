#Pruebas
##Herramientas para pruebas
¿Por qué usar herramientas en vez de probar todo manualmente?
Probar software manualmente es lento, propenso a errores humanos, y practicamente imposible de repetir de forma consistente cada vez que el codigo cambia. Las herramientas de prueba permiten automatizar la ejecuacion de pruebas, ejecutarlas rapidamente y de forma repetible, y generar reportes objetivos de resultados.

- Pruebas de interfaz: Simula las acciones de un usuario real interactuando ocn la interfaz (ej.Selenium)

###Gestion y seguimientos de pruebas 
Herramientas que no ejecutan pruebas directamente, sino que organizan los casos de pruebas, su docoumentacion y sus resultados.
- TestRail: Gestion de casos de prueba
- Jira: Seguimiento de bugs y casis de prueba dentro del flujo agil del equipo.

##Evaluacion de las pruebas 
NO basta con ejecutar pruebas y ver si "pasaron" o "fallaron", evaluar las pruebas es analizar los resultados obtenidos para responder preguntas mas importantes: ¿Qué tan bien está cubiertp el sistema por las preubas que hicimos? ¿Qué tan grave son los errores encontrados?. Es la etapa que convierte los resultados de las pruebas en una decision real sobre la calidad del softwre.
###Criterios de las pruebas
1. CObertura de codigo - Que porcentaje de lineas de codigo se ejecutaron durante  las pruebas 
1.2. Cobertura de requerimientos - Que porcentaje de los requirimientos especificados tiene al menos una prueba asociada
1.3. CObertura de casos de uso - Que porcentaje de los escenarios de uso del sistema fueron probados
2. Censidad de defectos: NUmero de errores encontrados en realcion al tamaño del softw
3. Severidad y prioridad de los efectos: NO todos los errores encontrados son igual de graves. Se clasifican en una escala como:
- Critico: El sistema no funciona o se cae por completo
- Alto: Una funcionalidad importante no trabja bien 
- Medio: UN problema notorio pero que tiene ..
4. Tasa de exito/dallo de casos de pruebas: Porcentaje de casos de pruebas que pasaron contra los que fallaron, un un momento dado del proyecto. 
5. Criterios de salida: 
- Cierto porcentaje minimo de cobertura de codigo alcanzado
- Cierto defectos criticos o de alta severidad abiertos
- Todos los casos de pruebas planeados fueron ejecutados 
- LOs defectos restatntes son de baja sveridad y aceptados por el cliente. 

##Notas
###Los 3 pilares de la seguridad 
- Privacidad: NO todos tienen acceso a toda la informacion
- Integridad: Informacion completa y correcta
- Disponibilidad 


Tarea: Plan de pruebas sin caso de uso y cronograma 





