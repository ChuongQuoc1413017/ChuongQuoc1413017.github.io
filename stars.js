/* The stars of my constellation. Each new graph turns one random node per section into a
   named star, showing one random fact: [label on the star, sentence shown when pointed at]. */
const STARS = [
  { to: 'about', name: 'About', facts: [
    ['Quantum algorithms', 'I study how circuit connectivity shapes the trainability of quantum algorithms.'],
    ['Network science', 'I work on hypergraph dynamics, higher-order interactions and network sampling.'],
    ['Property testing', 'I am interested in testing quantum states, processes and combinatorial structures.']] },
  { to: 'path', name: 'Path', facts: [
    ['Duy Tan University', 'I have been an assistant researcher at Duy Tan University since July 2025.'],
    ['MA at Buffalo', 'I hold an MA in Mathematics from the University at Buffalo, SUNY.'],
    ['QuantumLab', 'I have been an affiliated member of QuantumLab since 2021.']] },
  { to: 'publications', name: 'Publications', facts: [
    ['13 papers', 'I have written or co-written 13 papers, four of them in journals.'],
    ['IQP circuits', 'We found a trade-off between connectivity and trainability in IQP circuits (Physica Scripta, 2026).'],
    ['QAOA light cones', 'I proved error bounds for measuring QAOA light cones early, verified in Lean (2026).'],
    ['Gibbs states', 'We prepared thermal states on up to 96 qubits of a quantum computer (2026).'],
    ['Quantum weights', 'I studied what it costs to share one quantum weight under a symmetry (2026).']] },
  { to: 'software', name: 'Software', facts: [
    ['Qsun', 'Qsun is my open-source quantum virtual machine, written in NumPy.'],
    ['HyperRD', 'HyperRD simulates dynamics on hypergraphs.'],
    ['Qmes', 'Qmes recommends an encoding circuit for quantum kernel methods.']] },
  { to: 'projects', name: 'Personal projects', facts: [
    ['Qsun Online', 'You can run Qsun, my quantum virtual machine, in your browser.'],
    ['Scientific sleuth', 'I made an interactive course on checking quantum computing and AI research.'],
    ['Agent simulations', 'I built six multi-agent simulations that run live in the browser.'],
    ['Conan card game', 'I made an unofficial beginner’s guide to the Detective Conan Card Game.']] },
  { to: 'talks', name: 'Talks', facts: [
    ['Qiskit tutorial', 'I taught a Qiskit and Python tutorial at the School on Quantum Optimization Algorithms 2026.'],
    ['Winter School', 'I lectured on quantum algorithms at the Quantum Winter School in 2025.'],
    ['Qsun at PIPC', 'I presented Qsun at PIPC 2025, celebrating 100 years of quantum physics.']] },
  { to: 'teaching', name: 'Teaching and service', facts: [
    ['Teaching', 'I was a teaching assistant for a graduate class in quantum algorithms.'],
    ['Lecture notes', 'I wrote lecture notes on quantum algorithms, classical simulation, quantum machine learning and Lie algebras.'],
    ['Mentoring', 'I mentored undergraduates in the Directed Reading Project at Buffalo.'],
    ['Peer review', 'I review for SoftwareX, Quantum Machine Intelligence, Scientific Reports and SOICT.']] },
  { to: 'contact', name: 'Contact', facts: [
    ['Say hello', 'I am glad to hear about collaborations, talks and open problems.']] }
];
