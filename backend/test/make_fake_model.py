"""Builds test/fixtures/fake.onnx: same inputs and output as the real MMS-TTS
exports (input_ids int64 [1,n], speed float32 scalar -> waveform float32 [1,t]),
but tiny, so the server can be tested without downloading the real voices.
The output has 256 samples per token and gets shorter as speed goes up."""
import onnx, numpy as np
from onnx import helper, TensorProto, numpy_helper
c = lambda name, arr, dt: numpy_helper.from_array(np.array(arr, dtype=dt), name)
nodes = [
    helper.make_node('Cast', ['input_ids'], ['f'], to=TensorProto.FLOAT),
    helper.make_node('Tile', ['f', 'reps'], ['tiled']),                 # [1, n*256]
    helper.make_node('Shape', ['tiled'], ['shp']),
    helper.make_node('Gather', ['shp', 'idx1'], ['len'], axis=0),       # [1]
    helper.make_node('Cast', ['len'], ['lenf'], to=TensorProto.FLOAT),
    helper.make_node('Div', ['lenf', 'speed'], ['newf']),               # len / speed
    helper.make_node('Cast', ['newf'], ['newlen'], to=TensorProto.INT64),
    helper.make_node('Concat', ['tiled', 'tiled', 'tiled', 'tiled'], ['long'], axis=1),  # room for speed >= 0.25
    helper.make_node('Slice', ['long', 'zero', 'newlen', 'axis1'], ['cut']),
    helper.make_node('Mul', ['cut', 'k'], ['ph']),
    helper.make_node('Sin', ['ph'], ['s']),
    helper.make_node('Mul', ['s', 'amp'], ['waveform']),
]
inits = [c('reps', [1, 256], np.int64), c('idx1', [1], np.int64), c('zero', [0], np.int64),
         c('axis1', [1], np.int64), c('k', 0.3, np.float32), c('amp', 0.5, np.float32)]
g = helper.make_graph(nodes, 'fake_mms',
    [helper.make_tensor_value_info('input_ids', TensorProto.INT64, [1, 'n']),
     helper.make_tensor_value_info('speed', TensorProto.FLOAT, [])],
    [helper.make_tensor_value_info('waveform', TensorProto.FLOAT, [1, 't'])], inits)
m = helper.make_model(g, opset_imports=[helper.make_opsetid('', 17)])
m.ir_version = 8
onnx.checker.check_model(m)
onnx.save(m, 'test/fixtures/fake.onnx')
print('ok')
