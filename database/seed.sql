INSERT INTO specializations (id, name, description) VALUES
 (1,'Artificial Intelligence','Machine learning, reasoning and intelligent agents.'),
 (2,'Cybersecurity','Protecting systems, networks and data from attack.'),
 (3,'Data Science','Statistics, data engineering and analytics.'),
 (4,'Information Systems and Software Engineering','Designing, building and maintaining software systems.');

INSERT INTO criteria (id, name, direction, weight, sort_order) VALUES
 (1,'Programming','max',0.2000,1),
 (2,'Mathematics','max',0.1500,2),
 (3,'Alignment with student competencies','max',0.2000,3),
 (4,'Career opportunities','max',0.2000,4),
 (5,'Difficulty','min',0.1000,5),
 (6,'Personal interest','max',0.1500,6);

INSERT INTO students (id, full_name, email, gpa, strengths, interests, career_goal) VALUES
 (1,'Amina Benali','amina.benali@example.edu',15.20,'Algorithms, statistics','Machine learning, research','ML engineer'),
 (2,'Yacine Merabet','yacine.merabet@example.edu',13.80,'Networking, operating systems','Penetration testing, CTFs','Security analyst');

-- Columns: student, specialization, criterion, score
INSERT INTO evaluations (student_id, specialization_id, criterion_id, score) VALUES
 (1,1,1,8),(1,1,2,9),(1,1,3,9),(1,1,4,9),(1,1,5,8),(1,1,6,10),
 (1,2,1,7),(1,2,2,6),(1,2,3,6),(1,2,4,8),(1,2,5,7),(1,2,6,6),
 (1,3,1,7),(1,3,2,9),(1,3,3,8),(1,3,4,9),(1,3,5,6),(1,3,6,8),
 (1,4,1,9),(1,4,2,5),(1,4,3,7),(1,4,4,7),(1,4,5,4),(1,4,6,5),
 (2,1,1,7),(2,1,2,6),(2,1,3,5),(2,1,4,9),(2,1,5,8),(2,1,6,6),
 (2,2,1,8),(2,2,2,6),(2,2,3,9),(2,2,4,8),(2,2,5,7),(2,2,6,10),
 (2,3,1,7),(2,3,2,7),(2,3,3,6),(2,3,4,8),(2,3,5,6),(2,3,6,5),
 (2,4,1,9),(2,4,2,5),(2,4,3,7),(2,4,4,7),(2,4,5,4),(2,4,6,6);
