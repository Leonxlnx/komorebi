const gl = document.getElementById('c').getContext('webgl2');
const d = gl.getExtension('WEBGL_debug_renderer_info');
window.info = { r: gl.getParameter(d.UNMASKED_RENDERER_WEBGL), timer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'), cbf: !!gl.getExtension('EXT_color_buffer_float'), lin: !!gl.getExtension('OES_texture_float_linear'), tu: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), t3d: gl.getParameter(gl.MAX_3D_TEXTURE_SIZE), db: gl.getParameter(gl.MAX_DRAW_BUFFERS), md: !!gl.getExtension('WEBGL_multi_draw'), ps: !!gl.getExtension('KHR_parallel_shader_compile'), aniso: !!gl.getExtension('EXT_texture_filter_anisotropic'), clip: !!gl.getExtension('EXT_clip_control'), gpu: !!navigator.gpu };
window.__ready = true;
