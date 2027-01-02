// System 4 geometry on a 24-unit grid. The thin outline rounds the tips of the solid shapes.
(() => {
  const ring = (x, y, radius) =>
    `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;
  const step = "M8 3.5l8.5 8.5L8 20.5l-.2-3.8 4.7-4.7-4.7-4.7Z";
  const star = "M12 1.8l3.1 6.5 7.1 1-5.2 5 .9 7.1-5.9-3.2-5.9 3.2.9-7.1-5.2-5 7.1-1Z";
  const shapes = {
    home: "M1.5 11.4 12 2l10.5 9.4-1.8 2L12 5.6l-8.7 7.8ZM5 13l7-6.2 7 6.2v8h-5v-6h-4v6H5Z",
    play: "M5 2.8 21 12 5 21.2Z",
    confirmMove: "M2 12.4l2.4-2.5 5 5L19.6 4.7H23l-.2 1.8L9.4 20Z",
    reverb: "M2 2h2v20H2Zm4 3h2v14H6Zm4 2h2v10h-2Zm4 2h2v6h-2Zm4 1.5h2v3h-2Z",
    wave: "M2 9h2v6H2Zm4-4h2v14H6Zm5-3h2v20h-2Zm5 5h2v10h-2Zm4 3h2v4h-2Z",
    preview: ring(5.5, 18.5, 3.7) + ring(5.5, 18.5, 1.6)
      + "M9 13l7.6-7.6h-5.8l2.4-2.6H21v7.8L18.4 13V7.2L11 14.8Z",
    snapshotStart: "M3 3h2.7v18H3Zm5 9L20.5 3v18Z",
    snapshotReturn: "M2 2.5 4.2 4.7V7A10 10 0 1 1 2.6 15.4L4.5 14a7.8 7.8 0 1 0 1.6-7H9l2.2 2.2H2Z"
      + ring(12, 12, 2.3),
    snapshotAdd: "M2 9V2h7L7 4H4v3ZM22 15v7h-7l2-2h3v-3ZM11 5h2v6h6v2h-6v6h-2v-6H5v-2h6Z",
    hint: "M9 17c0-3.5-4-4.1-4-8.6a7 7 0 0 1 14 0c0 4.5-4 5.1-4 8.6Zm2-2h2c.8-2.7 3.8-3.5 3.8-6.6a4.8 4.8 0 0 0-9.6 0c0 3.1 3 3.9 3.8 6.6ZM9 19h6l-1.6 3h-2.8Z",
    solution: "M3 3h18v18H3Zm2.4 2.4v13.2h13.2V5.4ZM7 12l1.7-1.7 2.4 2.4 4.5-4.6 1.7 1.7-6.2 6.3Z",
    paths: "M10.7 21v-6L4.5 8.8v3.8L2 10V3.8h6.2l2.5 2.5H7L12 11.3l5-5h-3.7l2.5-2.5H22V10l-2.5 2.6V8.8L13.3 15v6Z",
    eye: "M1 12Q12-4 23 12Q12 28 1 12ZM4.2 12Q12.4.9 19.8 12Q11.6 23.1 4.2 12Z" + ring(12, 12, 3),
    plus: "M10.5 3h3v7.5H21v3h-7.5V21h-3v-7.5H3v-3h7.5Z",
    zen: "M2 9V2h7L6.6 4.5H4.5v2.1ZM15 2h7v7l-2.5-2.4V4.5h-2.1ZM22 15v7h-7l2.4-2.5h2.1v-2.1ZM9 22H2v-7l2.5 2.4v2.1h2.1Z"
      + ring(12, 12, 5.3) + ring(12, 12, 3.1),
    stats: "M3 21v-7l3-3v10Zm7.5 0V10l3-3v14Zm7.5 0V6l3-3v18Z",
    remove: "M2 2h8v8H2Zm12 0h8v8h-8ZM2 14h8v8H2Zm11.5-.5 2.3.1 2.2 2.3 2.2-2.3 2.3-.1-.1 2.3-2.3 2.2 2.3 2.2.1 2.3-2.3-.1-2.2-2.3-2.2 2.3-2.3.1.1-2.3 2.3-2.2-2.3-2.2Z",
    close: "M4 4l3.5.2 4.5 4.6 4.5-4.6L20 4l-.2 3.5-4.6 4.5 4.6 4.5.2 3.5-3.5-.2-4.5-4.6-4.5 4.6L4 20l.2-3.5L8.8 12 4.2 7.5Z",
    flag: "M4 22V3h16l-4.5 5L20 13H6.7v6.3Z",
    next: step,
    last: "M5 3.5l8.5 8.5L5 20.5l-.2-3.8L9.5 12 4.8 7.3ZM16 4h2.7v16H16Z",
    undo: "M2 10l7-7v3.6L7 8.7h7a7.3 7.3 0 0 1 0 14.6h-2l-2.6-2.6H14a4.7 4.7 0 0 0 0-9.4H7l2 2.1V17Z",
    draw: "M4 7h17l-2 2.6H2ZM5 14.4h17L20 17H3Z",
    setup: "M2 5h12V3h2.5v2H22v2.5h-5.5v2H14v-2H2ZM2 16.5h5.5v-2H10v2h12V19H10v2H7.5v-2H2Z",
    favorite: star,
    star: star + "M12 7l1.7 3.4 3.7.5-2.7 2.6.5 3.7-3.2-1.7-3.2 1.7.5-3.7-2.7-2.6 3.7-.5Z",
  };
  const reverse = { previous: "next", first: "last" };

  function create(name, size = 22) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "lfs-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", shapes[reverse[name] ?? name]);
    if (reverse[name]) path.setAttribute("transform", "translate(24 0) scale(-1 1)");
    path.setAttribute("fill", "currentColor");
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", ".85");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  globalThis.LichessIcons = { create };
})();
