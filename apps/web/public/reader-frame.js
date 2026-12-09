// Called by the desktop app (window.eval) each time the reader reads a box.
window.elioscopeFrame = function (ok) {
  var frame = document.getElementById('frame');
  frame.className = ok ? '' : 'miss';
  void frame.offsetWidth; // restart the animation
  frame.className = ok ? 'on' : 'miss on';
};
