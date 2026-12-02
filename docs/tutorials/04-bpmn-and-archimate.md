# 4 · BPMN and ArchiMate

A document can hold BPMN and ArchiMate sheets next to its mind maps. On these sheets an element has a type from the notation, and the app checks some rules of the notation as hints.

Shortcuts are written with the macOS symbols the app shows. On Windows and Linux, Ctrl replaces ⌘.

## 1. A BPMN process from the template

Click "New" and choose "BPMN process". The template is a small order process: a pool "Company" with the lanes "Sales" and "Warehouse", tasks, a gateway and two end events.

On the left is the element palette, grouped into "Events", "Activities", "Gateways", "Pools and lanes" and "Data and annotations". "Find element …" filters it.

![The BPMN template with the element palette on the left](img/04-bpmn-template.png)

To start with an empty diagram instead, click "+ BPMN" or "+ ArchiMate" next to the sheet tabs at the bottom.

## 2. Add an element

1. Type `data` into "Find element …".
2. Drag "Data store" from the palette into the lane "Warehouse" and drop it left of "Pick goods". (A click on a palette entry adds the element at the next free place instead.)
3. The new element is selected: type `Stock` and press Enter.

## 3. Connect two elements

1. Click "Pick goods", then hold ⇧ and click "Stock".
2. Click "Connect" in the toolbar or press ⌘L.
3. The new connection is selected, and the palette shows a "Relationship" list. Choose "Data association". The other entries are "Sequence flow", "Message flow" and "Association".

The line takes the look the notation prescribes for that relationship.

![The data store connected to "Pick goods" by a data association](img/04-bpmn-connect.png)

## 4. Tab adds the next element, and what a rule hint looks like

On a diagram sheet, Tab adds the next element and connects it with a sequence flow in one step (toolbar: "Next").

1. Click the end event "Order refused".
2. Press Tab, type `Archive`, press Enter.

BPMN does not allow this: nothing follows an end event. The app draws it anyway, marks the end event with a warning sign, and lists the problem under "Hints" at the bottom of the palette: *The end event "Order refused" has an outgoing sequence flow. Nothing follows an end event.* A click on the hint selects the elements concerned.

![A rule hint after continuing behind an end event](img/04-bpmn-hint.png)

Hints never block you. Press ⌘Z to take the step back.

To change what an element is, select it and pick another entry from the "Type" list at the top of the palette, for example "User task" or "Service task".

## 5. An ArchiMate layered view

Click "New" and choose "ArchiMate layered view". The template has the frames "Business", "Application" and "Technology". The palette now lists the ArchiMate elements by layer, in the usual layer colours.

![The ArchiMate template](img/04-archimate-template.png)

1. Find "Node" in the palette, drag it into the frame "Technology", left of "Database service", and name it `Server rack`.
2. Click "Server rack", ⇧-click "Database service", press ⌘L.
3. Choose "Realization" from the "Relationship" list.

![A node realizing the database service](img/04-archimate-connect.png)

## 6. BPMN and ArchiMate elements inside a mind map

You do not need a diagram sheet to use the elements.

1. Create a "Blank mind map" and add the topics "Process" and "Systems" (Tab, Enter).
2. Click "Elements" in the toolbar. The palette opens with a switch between "BPMN" and "ArchiMate".
3. Select "Process" and click "User task" in the palette. The element is added as a subtopic; type its name and press Enter.
4. Switch to "ArchiMate", select "Systems" and click "Application Component".
5. An ordinary topic becomes an element when you select it and choose a "Type" at the top of the palette. "Topic (no type)" turns it back.

![A mind map with two BPMN tasks and two ArchiMate elements](img/04-mindmap-elements.png)

The elements stay part of the mind map: they move with the layout, and they can carry notes, tasks and people like any topic.

## Exchange with other tools

On a BPMN sheet, "Export" (⌘E) offers the additional format "BPMN 2.0"; an ArchiMate sheet is exported as an ArchiMate exchange file. "Open or import …" (⌘O) reads both formats. The files have been checked by reading them back in, but they have not yet been opened in Camunda Modeler, bpmn.io or Archi.
